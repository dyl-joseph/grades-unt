#![forbid(unsafe_code)]

use crate::model::{
    ApiResult, BlobId, Object, Page, component, course_path, js_space, json, object,
};
use icu_collator::Collator;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use unicode_normalization::UnicodeNormalization;

#[derive(Deserialize)]
struct Entry {
    id: BlobId,
    tokens: Vec<String>,
    #[serde(deserialize_with = "object")]
    preview: Preview,
}

#[derive(Deserialize, Serialize)]
struct Preview {
    prefix: String,
    number: String,
    title: String,
    #[serde(skip_deserializing)]
    path: String,
}

struct CourseSearch {
    index: usize,
    compact_code: String,
    title: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Instructor {
    first_name: String,
    last_name: String,
    path: String,
}

struct InstructorSearch {
    instructor: Instructor,
    key: String,
    full_name: String,
    short_name: Option<String>,
}

#[derive(Default)]
pub struct Catalog {
    ids: HashMap<(String, String), BlobId>,
    previews: Vec<Preview>,
    instructor_courses: HashMap<String, Vec<usize>>,
    courses: Vec<CourseSearch>,
    instructors: Vec<InstructorSearch>,
}

fn normalized(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    for c in text.nfkc() {
        if js_space(c) {
            space = !out.is_empty();
        } else {
            if space {
                out.push(' ');
                space = false;
            }
            out.push(c);
        }
    }
    out
}

fn top_eight<'a, T>(matches: impl Iterator<Item = (u8, &'a T)>) -> Vec<&'a T> {
    const LIMIT: usize = 8;
    let mut hits = Vec::with_capacity(LIMIT);
    for (score, item) in matches {
        if score == 0 {
            continue;
        }
        let pos = hits.partition_point(|(rank, _)| *rank >= score);
        if pos < LIMIT {
            if hits.len() == LIMIT {
                hits.pop();
            }
            hits.insert(pos, (score, item));
        }
    }
    hits.into_iter().map(|(_, item)| item).collect()
}

impl Catalog {
    pub fn parse(bytes: &[u8]) -> ApiResult<Self> {
        let entries: Vec<Object<Entry>> =
            serde_json::from_slice(bytes).map_err(|_| "Invalid grade manifest")?;
        let mut catalog = Self::default();
        let mut seen = HashSet::new();
        for (index, Object(entry)) in entries.into_iter().enumerate() {
            let Entry {
                id,
                tokens,
                mut preview,
            } = entry;
            catalog
                .ids
                .entry((preview.prefix.to_lowercase(), preview.number.to_lowercase()))
                .or_insert(id);
            let prefix = normalized(&preview.prefix).to_lowercase();
            let number = normalized(&preview.number).to_lowercase();
            let title = normalized(&preview.title).to_lowercase();
            if seen.insert(format!("{prefix}|{number}|{title}")) {
                catalog.courses.push(CourseSearch {
                    index,
                    compact_code: format!("{prefix}{number}").replace(' ', ""),
                    title,
                });
            }
            preview.path = course_path(&preview.prefix, &preview.number);
            catalog.previews.push(preview);
            for token in tokens.iter().skip(2) {
                catalog.add_instructor(token, index);
            }
        }
        let collator = Collator::try_new(Default::default(), Default::default())
            .map_err(|_| "Could not sort the grade manifest")?;
        catalog.courses.sort_by(|a, b| {
            let a = &catalog.previews[a.index];
            let b = &catalog.previews[b.index];
            collator
                .compare(&a.prefix, &b.prefix)
                .then_with(|| collator.compare(&a.number, &b.number))
        });
        catalog.instructors.sort_by(|a, b| {
            collator
                .compare(&a.instructor.last_name, &b.instructor.last_name)
                .then_with(|| collator.compare(&a.instructor.first_name, &b.instructor.first_name))
        });
        Ok(catalog)
    }

    fn add_instructor(&mut self, token: &str, index: usize) {
        let Some((last, first)) = token.split_once(',') else {
            return;
        };
        let first_name = normalized(first);
        let last_name = normalized(last);
        if first_name.is_empty() || last_name.is_empty() {
            return;
        }
        let first = first_name.to_lowercase();
        let last = last_name.to_lowercase();
        let key = format!("{last},{first}");
        let courses = self.instructor_courses.entry(key.clone()).or_default();
        if courses.is_empty() {
            let slug = component(&format!("{last_name},{first_name}"));
            self.instructors.push(InstructorSearch {
                instructor: Instructor {
                    path: format!("/instructor/{slug}"),
                    first_name,
                    last_name,
                },
                key,
                full_name: format!("{first} {last}"),
                short_name: first
                    .split_once(' ')
                    .map(|(given, _)| format!("{given} {last}")),
            });
        }
        if courses.last() != Some(&index) {
            courses.push(index);
        }
    }

    pub fn course_id(&self, prefix: &str, number: &str) -> Option<&BlobId> {
        self.ids.get(&(
            prefix.trim_matches(js_space).to_lowercase(),
            number.trim_matches(js_space).to_lowercase(),
        ))
    }

    pub fn search(&self, query: &str) -> ApiResult<String> {
        #[derive(Serialize, Default)]
        struct Results<'a> {
            courses: Vec<&'a Preview>,
            instructors: Vec<&'a Instructor>,
        }
        let query = normalized(query).to_lowercase();
        if query.encode_utf16().nth(1).is_none() {
            return json(&Results::default());
        }
        let compact = query.replace(' ', "");
        let name = query.replace(" ,", ",").replace(", ", ",");
        let courses = top_eight(self.courses.iter().map(|course| {
            let score = if course.compact_code == compact {
                120
            } else if course.compact_code.starts_with(&compact) {
                100
            } else if course.compact_code.contains(&compact) {
                80
            } else if course.title.starts_with(&query) {
                70
            } else if course.title.contains(&query) {
                50
            } else {
                0
            };
            (score, &self.previews[course.index])
        }));
        let instructors = top_eight(self.instructors.iter().map(|entry| {
            let short = entry.short_name.as_deref();
            let score = if entry.full_name == query || short == Some(query.as_str()) {
                120
            } else if entry.key.starts_with(&name) {
                100
            } else if entry.key.contains(&name) {
                90
            } else if entry.full_name.starts_with(&query)
                || short.is_some_and(|s| s.starts_with(&query))
            {
                100
            } else {
                0
            };
            (score, &entry.instructor)
        }));
        json(&Results {
            courses,
            instructors,
        })
    }

    pub fn instructor_page(&self, first: &str, last: &str, page: Page) -> ApiResult<String> {
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct InstructorPage<'a> {
            first_name: &'a str,
            last_name: &'a str,
            total_courses: usize,
            offset: usize,
            next_offset: Option<usize>,
            courses: Vec<&'a Preview>,
        }
        let key = format!(
            "{},{}",
            normalized(last).to_lowercase(),
            normalized(first).to_lowercase()
        );
        let indices = self
            .instructor_courses
            .get(&key)
            .map_or(&[][..], Vec::as_slice);
        json(&InstructorPage {
            first_name: first,
            last_name: last,
            total_courses: indices.len(),
            offset: page.offset,
            next_offset: page.next_offset(indices.len()),
            courses: page
                .items(indices)
                .iter()
                .map(|&i| &self.previews[i])
                .collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn entry(id: usize, number: &str, names: &[&str]) -> Value {
        let mut tokens = vec!["CSCE", "Data, Structures"];
        tokens.extend(names);
        json!({
            "id": format!("{id:032x}.bin"), "tokens": tokens,
            "preview": { "prefix": "CSCE", "number": number, "title": "Data, Structures" },
        })
    }

    fn catalog(entries: Vec<Value>) -> Catalog {
        Catalog::parse(&serde_json::to_vec(&entries).unwrap()).unwrap()
    }

    fn search(catalog: &Catalog, query: &str) -> Value {
        serde_json::from_str(&catalog.search(query).unwrap()).unwrap()
    }

    #[test]
    fn a_manifest_cannot_select_paths_outside_the_blob_directory() {
        let mut corrupt = entry(0, "1010", &[]);
        corrupt["id"] = json!("../manifest.bin");
        assert!(Catalog::parse(&serde_json::to_vec(&[corrupt]).unwrap()).is_err());
    }

    #[test]
    fn entries_and_previews_must_be_objects() {
        let mut row = entry(0, "1010", &[]);
        let array = json!([row["id"], row["tokens"], row["preview"]]);
        assert!(Catalog::parse(&serde_json::to_vec(&[array]).unwrap()).is_err());
        row["preview"] = json!(["CSCE", "1010", "Data"]);
        assert!(Catalog::parse(&serde_json::to_vec(&[row]).unwrap()).is_err());
    }

    #[test]
    fn search_uses_normalized_codes_and_names_but_keeps_the_first_spelling() {
        let data = catalog(vec![
            entry(1, "10/10", &["García, Ana   María", "garcía,ana maría"]),
            entry(2, "10/10", &["Garci\u{301}a,Ana María"]),
        ]);
        assert_eq!(
            data.course_id(" csce ", "10/10"),
            Some(&BlobId::try_from(format!("{:032x}.bin", 1)).unwrap())
        );
        assert_eq!(
            search(&data, "ＣＳＣＥ 10/10")["courses"],
            json!([{
                "prefix": "CSCE", "number": "10/10", "title": "Data, Structures",
                "path": "/course/CSCE/10%2F10"
            }])
        );
        assert_eq!(search(&data, "data, structures")["instructors"], json!([]));
        for name in ["ana garcía", "Ana María   García", " Garci\u{301}a , Ana "] {
            assert_eq!(
                search(&data, name)["instructors"],
                json!([{
                    "firstName": "Ana María", "lastName": "García",
                    "path": "/instructor/Garc%C3%ADa%2CAna%20Mar%C3%ADa"
                }])
            );
        }
    }

    #[test]
    fn exact_instructor_pages_preserve_manifest_order_and_count_each_entry_once() {
        let data = catalog(vec![
            entry(1, "2000", &["He,Yan", "He,Yan"]),
            entry(2, "1000", &["He,Yanyan"]),
            entry(3, "1001", &["He,Yan"]),
        ]);
        let page = |offset| {
            serde_json::from_str::<Value>(
                &data
                    .instructor_page("YAN", "he", Page { offset, limit: 1 })
                    .unwrap(),
            )
            .unwrap()
        };
        assert_eq!(page(0)["totalCourses"], 2);
        assert_eq!(page(0)["courses"][0]["number"], "2000");
        assert_eq!(page(0)["nextOffset"], 1);
        assert_eq!(page(1)["courses"][0]["number"], "1001");
        assert_eq!(page(usize::MAX)["courses"], json!([]));
        assert_eq!(page(usize::MAX)["nextOffset"], Value::Null);
    }

    #[test]
    fn higher_scores_displace_the_last_tie_in_each_group() {
        let mut entries: Vec<_> = (0..10)
            .rev()
            .map(|i| {
                let mut course = entry(i, &format!("10{i}"), &[&format!("Adams{i},Jo")]);
                course["preview"]["prefix"] = json!("ACSCE");
                course
            })
            .collect();
        entries.push(entry(10, "10", &["Zed,Jo"]));
        entries.push(entry(11, "11", &["Jo,Al", "Äbel,Jo"]));
        let data = catalog(entries);
        let codes = search(&data, "csce10");
        assert_eq!(codes["courses"].as_array().unwrap().len(), 8);
        assert_eq!(codes["courses"][0]["number"], "10");
        assert_eq!(codes["courses"][7]["number"], "106");
        let names = search(&data, "Jo");
        assert_eq!(names["instructors"].as_array().unwrap().len(), 8);
        assert_eq!(names["instructors"][0]["lastName"], "Jo");
        assert_eq!(names["instructors"][1]["lastName"], "Äbel");
        assert_eq!(names["instructors"][7]["lastName"], "Adams5");
    }
}
