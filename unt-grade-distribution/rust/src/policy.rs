#![forbid(unsafe_code)]

use crate::{
    LimitGroup, LimitResult,
    model::{MAX_SAFE_INTEGER, Object},
};
use serde::Deserialize;
use std::net::IpAddr;

pub fn limit_group(pathname: &str) -> Option<LimitGroup> {
    match pathname {
        "/encrypted/manifest.json" => Some(LimitGroup::Manifest),
        "/encrypted" => Some(LimitGroup::Data),
        path if path.starts_with("/encrypted/") => Some(LimitGroup::Data),
        "/api/mcp" | "/api/mcp/" => Some(LimitGroup::Mcp),
        "/api/search-log" | "/api/search-log/" => Some(LimitGroup::Log),
        _ => None,
    }
}

pub fn client_ip(value: &str) -> Option<String> {
    match value.parse::<IpAddr>().ok()?.to_canonical() {
        IpAddr::V4(ip) => Some(ip.to_string()),
        IpAddr::V6(ip) => {
            let [a, b, c, d, ..] = ip.segments();
            Some(format!("{a:x}:{b:x}:{c:x}:{d:x}::/64"))
        }
    }
}

#[derive(Deserialize)]
struct Reply {
    result: [u64; 3],
}

pub fn decision(body: &str, limit: f64) -> Option<LimitResult> {
    let Object(reply): Object<Reply> = serde_json::from_str(body).ok()?;
    match reply.result {
        [1, remaining @ 0..=MAX_SAFE_INTEGER, 0] if (remaining as f64) < limit => {
            Some(LimitResult {
                allowed: true,
                remaining: remaining as f64,
                retry_after: 0.0,
            })
        }
        [0, 0, millis @ 1..=MAX_SAFE_INTEGER] => Some(LimitResult {
            allowed: false,
            remaining: 0.0,
            retry_after: millis.div_ceil(1000) as f64,
        }),
        _ => None,
    }
}
