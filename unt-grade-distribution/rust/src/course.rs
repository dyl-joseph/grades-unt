#![forbid(unsafe_code)]

use crate::model::{
    ApiResult, BlobId, MAX_SAFE_INTEGER, Object, Page, course_path, js_space, json, object,
    read_bounded,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use icu_collator::{Collator, CollatorBorrowed};
use ring::{aead, pbkdf2};
use serde::{Deserialize, Deserializer, Serialize};
use std::{
    cmp::Reverse,
    num::{NonZeroU32, NonZeroU64},
    path::Path,
};

const INVALID_METADATA: &str = "Invalid course metadata";
const INVALID_COURSE: &str = "Invalid course data";

#[derive(Deserialize)]
struct Metadata {
    iv: String,
    salt: String,
    iterations: NonZeroU32,
}

#[derive(Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "UPPERCASE")]
struct Grades {
    a: u64,
    b: u64,
    c: u64,
    d: u64,
    f: u64,
    p: u64,
    np: u64,
    w: u64,
    i: u64,
}

impl Grades {
    fn record(&mut self, other: &Self, total: &mut u64) -> ApiResult<()> {
        for (sum, count) in [
            (&mut self.a, other.a),
            (&mut self.b, other.b),
            (&mut self.c, other.c),
            (&mut self.d, other.d),
            (&mut self.f, other.f),
            (&mut self.p, other.p),
            (&mut self.np, other.np),
            (&mut self.w, other.w),
            (&mut self.i, other.i),
        ] {
            *total = total
                .checked_add(count)
                .filter(|&n| n <= MAX_SAFE_INTEGER)
                .ok_or(INVALID_COURSE)?;
            *sum += count;
        }
        Ok(())
    }

    fn gpa(&self) -> Option<f64> {
        let letters = self.a + self.b + self.c + self.d + self.f;
        if letters == 0 {
            return None;
        }
        let points =
            4.0 * self.a as f64 + 3.0 * self.b as f64 + 2.0 * self.c as f64 + self.d as f64;
        Some((points / letters as f64 * 100.0).round() / 100.0)
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Instructor {
    first_name: String,
    last_name: String,
}

fn present<'de, T: Deserialize<'de>, D: Deserializer<'de>>(
    input: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(input).map(Some)
}

#[derive(Deserialize, Serialize)]
struct Spot {
    rating: f64,
    #[serde(deserialize_with = "Option::deserialize")]
    cei: Option<f64>,
    responses: NonZeroU64,
    enrolled: u64,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    evaluation: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Section {
    section_number: String,
    #[serde(deserialize_with = "object")]
    instructor: Instructor,
    #[serde(deserialize_with = "Option::deserialize")]
    year: Option<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    term: Option<String>,
    #[serde(deserialize_with = "object")]
    grades: Grades,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    spot: Option<Object<Spot>>,
}

impl Section {
    fn semester(&self, collator: &CollatorBorrowed<'_>) -> impl Ord + use<> {
        let year = self
            .year
            .as_deref()
            .unwrap_or_default()
            .trim_matches(js_space);
        let term = self
            .term
            .as_deref()
            .unwrap_or_default()
            .trim_matches(js_space);
        let label = match (term, year) {
            ("", "") => "Fall 2025".to_owned(),
            ("", _) => year.to_owned(),
            _ if term.contains(year) => term.to_owned(),
            _ => format!("{term} {year}"),
        };
        let year = label
            .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .find(|s| s.len() == 4 && s.bytes().all(|b| b.is_ascii_digit()))
            .and_then(|s| s.parse::<u16>().ok());
        let lower = label.to_ascii_lowercase();
        let term = ["winter", "spring", "maymester", "summer", "fall"]
            .iter()
            .position(|term| lower.contains(term));
        let mut label_key = Vec::new();
        let Ok(()) = collator.write_sort_key_to(&label, &mut label_key);
        (Reverse((year, term)), label_key)
    }
}

#[derive(Deserialize)]
struct CourseFile {
    prefix: String,
    number: String,
    title: String,
    sections: Vec<Object<Section>>,
}

pub struct Course {
    data: CourseFile,
    path: String,
    total_grades: u64,
    aggregate_grades: Grades,
    gpa: Option<f64>,
    weight: u64,
}

impl Course {
    pub fn load(directory: &Path, id: &BlobId, key: &str) -> ApiResult<Self> {
        let path = id.path(directory);
        let metadata = read_bounded(&path.with_extension("meta.json"), 4096)?;
        let Object(meta): Object<Metadata> =
            serde_json::from_slice(&metadata).map_err(|_| INVALID_METADATA)?;
        let salt = STANDARD.decode(meta.salt).map_err(|_| INVALID_METADATA)?;
        let iv = STANDARD.decode(meta.iv).map_err(|_| INVALID_METADATA)?;
        let nonce = aead::Nonce::try_assume_unique_for_key(&iv).map_err(|_| INVALID_METADATA)?;
        if meta.iterations.get() > 1_000_000 || salt.len() != 16 {
            return Err(INVALID_METADATA);
        }
        let mut ciphertext = read_bounded(&path, 1024 * 1024)?;
        let mut derived = [0; 32];
        pbkdf2::derive(
            pbkdf2::PBKDF2_HMAC_SHA256,
            meta.iterations,
            &salt,
            key.as_bytes(),
            &mut derived,
        );
        let aes =
            aead::UnboundKey::new(&aead::AES_256_GCM, &derived).map_err(|_| INVALID_METADATA)?;
        let plaintext = aead::LessSafeKey::new(aes)
            .open_in_place(nonce, aead::Aad::empty(), &mut ciphertext)
            .map_err(|_| "Could not decrypt course grades")?;
        Self::prepare(plaintext)
    }

    fn prepare(plaintext: &[u8]) -> ApiResult<Self> {
        let Object(mut data): Object<CourseFile> =
            serde_json::from_slice(plaintext).map_err(|_| INVALID_COURSE)?;
        let mut aggregate_grades = Grades::default();
        let mut total_grades = 0;
        for Object(section) in &data.sections {
            if let Some(Object(spot)) = &section.spot
                && (spot.responses.get() > MAX_SAFE_INTEGER || spot.enrolled > MAX_SAFE_INTEGER)
            {
                return Err(INVALID_COURSE);
            }
            aggregate_grades.record(&section.grades, &mut total_grades)?;
        }
        data.sections
            .retain(|Object(s)| s.grades != Grades::default());
        let collator = Collator::try_new(Default::default(), Default::default())
            .map_err(|_| INVALID_COURSE)?;
        data.sections
            .sort_by_cached_key(|Object(s)| s.semester(&collator));
        let path = course_path(&data.prefix, &data.number);
        let weight = size_of::<Self>()
            + plaintext.len()
            + path.len()
            + data.sections.capacity() * size_of::<Section>();
        Ok(Self {
            data,
            path,
            total_grades,
            gpa: aggregate_grades.gpa(),
            aggregate_grades,
            weight: weight as u64,
        })
    }

    pub fn weight(&self) -> u64 {
        self.weight
    }

    pub fn page(&self, page: Page) -> ApiResult<String> {
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Response<'a> {
            prefix: &'a str,
            number: &'a str,
            title: &'a str,
            path: &'a str,
            total_sections: usize,
            offset: usize,
            next_offset: Option<usize>,
            total_grades: u64,
            aggregate_grades: &'a Grades,
            gpa: Option<f64>,
            sections: &'a [Object<Section>],
        }
        json(&Response {
            prefix: &self.data.prefix,
            number: &self.data.number,
            title: &self.data.title,
            path: &self.path,
            total_sections: self.data.sections.len(),
            offset: page.offset,
            next_offset: page.next_offset(self.data.sections.len()),
            total_grades: self.total_grades,
            aggregate_grades: &self.aggregate_grades,
            gpa: self.gpa,
            sections: page.items(&self.data.sections),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn section(id: &str, year: Option<&str>, term: Option<&str>) -> Value {
        json!({
            "sectionNumber": id, "year": year, "term": term,
            "instructor": {"firstName": "Ada", "lastName": "Fixture"},
            "grades": {"A": 0, "B": 0, "C": 0, "D": 0, "F": 0, "P": 1, "NP": 1, "W": 1, "I": 1}
        })
    }

    fn course(sections: &[Value]) -> ApiResult<Course> {
        let file =
            json!({"prefix": "CS", "number": "10/20", "title": "Algorithms", "sections": sections});
        Course::prepare(&serde_json::to_vec(&file).unwrap())
    }

    fn page(course: &Course, offset: usize, limit: usize) -> Value {
        serde_json::from_str(&course.page(Page { offset, limit }).unwrap()).unwrap()
    }

    #[test]
    fn pages_share_all_counts_and_letter_only_gpa() {
        let mut first = section("001", Some("2025"), Some("Fall"));
        first["grades"]["A"] = json!(3);
        first["grades"]["B"] = json!(1);
        let mut second = section("002", Some("2026"), Some("Spring"));
        second["grades"]["B"] = json!(2);
        second["grades"]["C"] = json!(2);
        second["spot"] =
            json!({"rating": 1.3344779400341213, "cei": null, "responses": 2, "enrolled": 4});
        let course = course(&[first.clone(), second.clone()]).unwrap();
        let one = page(&course, 0, 1);
        assert_eq!(one["path"], "/course/CS/10%2F20");
        assert_eq!(one["sections"], json!([second]));
        assert_eq!(one["nextOffset"], 1);
        assert_eq!(one["totalGrades"], 16);
        assert_eq!(one["gpa"], 3.13);
        let two = page(&course, 1, 1);
        assert_eq!(two["sections"], json!([first]));
        assert_eq!(two["nextOffset"], Value::Null);
        let past = page(&course, usize::MAX, 50);
        assert_eq!(past["sections"], json!([]));
        assert_eq!(
            past["aggregateGrades"],
            json!({"A": 3,"B": 3,"C": 2,"D": 0,"F": 0,"P": 2,"NP": 2,"W": 2,"I": 2})
        );
        assert_eq!(past["gpa"], one["gpa"]);
    }

    #[test]
    fn missing_semester_defaults_to_fall_2025_with_stable_ties() {
        let mut empty = section("empty", Some("2027"), Some("Spring"));
        empty["grades"] = json!(Grades::default());
        let sections = [
            empty,
            section("summer", Some("2025"), Some("Summer")),
            section("missing", None, None),
            section("fall", Some("2025"), Some("Fall 2025")),
            section("new", None, Some("Winter 2026")),
            section("custom", None, Some("test_semester")),
        ];
        let data = page(&course(&sections).unwrap(), 0, 25);
        assert_eq!(data["totalSections"], 5);
        assert_eq!(data["totalGrades"], 20);
        assert_eq!(data["gpa"], Value::Null);
        let ids: Vec<_> = data["sections"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["sectionNumber"].as_str().unwrap())
            .collect();
        assert_eq!(ids, ["new", "missing", "fall", "summer", "custom"]);
    }

    #[test]
    fn records_must_be_objects_even_when_arrays_have_the_right_field_order() {
        assert!(Course::prepare(br#"["CS","1010","Title",[]]"#).is_err());
        let mut row = section("1", None, None);
        for (field, invalid) in [
            ("instructor", json!(["Ada", "Fixture"])),
            ("grades", json!([0, 0, 0, 0, 0, 1, 1, 1, 1])),
            ("spot", json!([4.0, null, 1, 2])),
        ] {
            row[field] = invalid;
            assert!(course(&[row.clone()]).is_err(), "{field}");
            row = section("1", None, None);
        }
        let array = json!(["1", row["instructor"], null, null, row["grades"]]);
        assert!(course(&[array]).is_err());
    }

    #[test]
    fn invalid_or_unrepresentable_counts_and_incomplete_spot_are_rejected() {
        let mut row = section("1", None, None);
        for count in [
            json!(-1),
            json!(1.5),
            json!(MAX_SAFE_INTEGER),
            json!(u64::MAX),
        ] {
            row["grades"]["A"] = count;
            assert!(course(&[row.clone()]).is_err());
        }
        row["grades"]["A"] = json!(0);
        for spot in [
            Value::Null,
            json!({"rating": 4, "responses": 1, "enrolled": 4}),
            json!({"rating": 4, "cei": null, "responses": 0, "enrolled": 4}),
        ] {
            row["spot"] = spot;
            assert!(course(&[row.clone()]).is_err());
        }
    }
}
