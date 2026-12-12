#![deny(unsafe_code)]

mod catalog;
mod course;
mod event;
mod model;
mod policy;
mod store;

use model::{MAX_SAFE_INTEGER, Page};
use napi::{Error, Result};
use napi_derive::napi;

#[napi(discriminant = "kind", object_from_js = false)]
pub enum SearchEvent {
    Ready { body: String },
    Invalid { message: String },
}

#[napi]
pub fn search_event(body: String) -> SearchEvent {
    match event::row(&body) {
        Ok(body) => SearchEvent::Ready { body },
        Err(message) => SearchEvent::Invalid {
            message: message.into(),
        },
    }
}

#[napi]
pub fn normalize_client_ip(value: Option<String>) -> Option<String> {
    policy::client_ip(value.as_deref()?)
}

#[napi(string_enum = "lowercase")]
pub enum LimitGroup {
    Manifest,
    Data,
    Mcp,
    Log,
}

#[napi]
pub fn limit_group(pathname: String) -> Option<LimitGroup> {
    policy::limit_group(&pathname)
}

#[napi(object, object_from_js = false)]
pub struct LimitResult {
    pub allowed: bool,
    pub remaining: f64,
    pub retry_after: f64,
}

#[napi]
pub fn rate_limit_result(body: String, limit: f64) -> Result<LimitResult> {
    policy::decision(&body, limit)
        .ok_or_else(|| Error::from_reason("Invalid rate-limit store response"))
}

#[napi]
pub fn mcp_body_error(body: String) -> Option<String> {
    match serde_json::from_str::<serde_json::Value>(&body) {
        Ok(serde_json::Value::Array(_)) => {
            Some("MCP batch requests are not supported. Send one message per request.".into())
        }
        Ok(_) => None,
        Err(_) => Some("Invalid JSON body".into()),
    }
}

#[napi]
pub const MAX_PAGE_SIZE: u32 = 50;

fn page(offset: f64, limit: f64) -> Result<Page> {
    if !(0.0..=MAX_SAFE_INTEGER as f64).contains(&offset)
        || offset.fract() != 0.0
        || !(1.0..=f64::from(MAX_PAGE_SIZE)).contains(&limit)
        || limit.fract() != 0.0
    {
        return Err(Error::from_reason("Invalid page"));
    }
    Ok(Page {
        offset: offset as usize,
        limit: limit as usize,
    })
}

#[napi]
pub struct GradeData(store::Store);

#[napi]
impl GradeData {
    #[napi(constructor)]
    pub fn new(directory: String) -> Self {
        Self(store::Store::new(directory.into()))
    }

    #[napi]
    pub async fn search(&self, query: String) -> Result<String> {
        self.0
            .catalog()
            .await
            .and_then(|catalog| catalog.search(&query))
            .map_err(Error::from_reason)
    }

    #[napi]
    pub async fn get_instructor_courses(
        &self,
        first: String,
        last: String,
        offset: f64,
        limit: f64,
    ) -> Result<String> {
        let page = page(offset, limit)?;
        self.0
            .catalog()
            .await
            .and_then(|catalog| catalog.instructor_page(&first, &last, page))
            .map_err(Error::from_reason)
    }

    #[napi]
    pub async fn get_course(
        &self,
        prefix: String,
        number: String,
        offset: f64,
        limit: f64,
        key: Option<String>,
    ) -> Result<Option<String>> {
        self.0
            .course(&prefix, &number, page(offset, limit)?, key)
            .await
            .map_err(Error::from_reason)
    }
}
