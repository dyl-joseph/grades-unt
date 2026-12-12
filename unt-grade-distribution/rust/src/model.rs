#![forbid(unsafe_code)]

use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{DeserializeOwned, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::{fmt, fs::File, io::Read, marker::PhantomData, path::Path};

pub const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

pub type ApiResult<T> = Result<T, &'static str>;

// Serde normally accepts positional arrays for named structs. Grade files require JSON objects.
#[derive(Deserialize, Serialize)]
pub struct Object<T: DeserializeOwned>(#[serde(deserialize_with = "object")] pub T);

pub fn object<'de, T: Deserialize<'de>, D: Deserializer<'de>>(input: D) -> Result<T, D::Error> {
    struct Record<T>(PhantomData<T>);

    impl<'de, T: Deserialize<'de>> Visitor<'de> for Record<T> {
        type Value = T;

        fn expecting(&self, fmt: &mut fmt::Formatter) -> fmt::Result {
            fmt.write_str("a JSON object")
        }

        fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<T, M::Error> {
            T::deserialize(MapAccessDeserializer::new(map))
        }
    }
    input.deserialize_map(Record(PhantomData))
}

#[derive(Clone, Copy)]
pub struct Page {
    pub offset: usize,
    pub limit: usize,
}

impl Page {
    pub fn items<T>(self, values: &[T]) -> &[T] {
        let start = self.offset.min(values.len());
        &values[start..start.saturating_add(self.limit).min(values.len())]
    }

    pub fn next_offset(self, length: usize) -> Option<usize> {
        let next = self.offset.saturating_add(self.limit);
        (next < length).then_some(next)
    }
}

pub fn json(value: &impl Serialize) -> ApiResult<String> {
    serde_json::to_string(value).map_err(|_| "Could not encode grade data")
}

pub fn read_bounded(path: &Path, limit: u64) -> ApiResult<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)
        .and_then(|file| file.take(limit + 1).read_to_end(&mut bytes))
        .map_err(|_| "Could not read grade data")?;
    if bytes.len() as u64 > limit {
        return Err("Grade data exceeds the size limit");
    }
    Ok(bytes)
}

const COMPONENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

pub fn component(value: &str) -> String {
    utf8_percent_encode(value, COMPONENT).to_string()
}

pub fn course_path(prefix: &str, number: &str) -> String {
    format!("/course/{}/{}", component(prefix), component(number))
}

#[derive(Clone, Debug, Eq, Hash, PartialEq, serde::Deserialize)]
#[serde(try_from = "String")]
pub struct BlobId(String);

impl TryFrom<String> for BlobId {
    type Error = &'static str;

    fn try_from(value: String) -> ApiResult<Self> {
        let stem = value
            .strip_suffix(".bin")
            .ok_or("Invalid course file name")?;
        if stem.len() != 32
            || !stem
                .bytes()
                .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
        {
            return Err("Invalid course file name");
        }
        Ok(Self(value))
    }
}

impl BlobId {
    pub fn path(&self, directory: &Path) -> std::path::PathBuf {
        directory.join("blobs").join(&self.0)
    }
}

pub fn js_space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}
