#![forbid(unsafe_code)]

use crate::model::js_space;
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum SearchKind {
    Course,
    Instructor,
    Mixed,
    Unknown,
}

#[derive(Serialize)]
struct SearchRow<'a> {
    search_kind: SearchKind,
    source: &'a str,
    raw_query: Option<&'a str>,
    normalized_query: Option<String>,
    course_prefix: Option<&'a str>,
    course_number: Option<&'a str>,
    course_title: Option<&'a str>,
    result_count_courses: u64,
    result_count_instructors: u64,
}

fn text(value: &Value) -> Option<&str> {
    value
        .as_str()
        .map(|text| text.trim_matches(js_space))
        .filter(|s| !s.is_empty())
}

fn count(value: &Value) -> u64 {
    value.as_f64().unwrap_or_default() as u64
}

pub fn row(body: &str) -> Result<String, &'static str> {
    let input: Value = serde_json::from_str(body).map_err(|_| "Invalid JSON body")?;
    if !input.is_object() {
        return Err("JSON body must be an object");
    }
    let search_kind = match input["searchKind"].as_str() {
        Some("course") => SearchKind::Course,
        Some("instructor") => SearchKind::Instructor,
        Some("mixed") => SearchKind::Mixed,
        _ => SearchKind::Unknown,
    };
    let source = input["source"]
        .as_str()
        .filter(|s| matches!(*s, "compare" | "api" | "other"))
        .unwrap_or("site");
    let mut row = SearchRow {
        search_kind,
        source,
        raw_query: None,
        normalized_query: None,
        course_prefix: None,
        course_number: None,
        course_title: None,
        result_count_courses: count(&input["resultCountCourses"]),
        result_count_instructors: count(&input["resultCountInstructors"]),
    };
    if matches!(row.search_kind, SearchKind::Course) {
        let raw = text(&input["rawQuery"]).ok_or("rawQuery is required for course searches")?;
        row.raw_query = Some(raw);
        row.normalized_query = Some(text(&input["normalizedQuery"]).map_or_else(
            || {
                raw.split(js_space)
                    .filter(|word| !word.is_empty())
                    .collect::<Vec<_>>()
                    .join(" ")
                    .to_lowercase()
            },
            str::to_owned,
        ));
        row.course_prefix = text(&input["coursePrefix"]);
        row.course_number = text(&input["courseNumber"]);
        row.course_title = text(&input["courseTitle"]);
    }
    serde_json::to_string(&row).map_err(|_| "Invalid search event")
}
