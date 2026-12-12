#![forbid(unsafe_code)]

use crate::catalog::Catalog;
use crate::course::Course;
use crate::model::{ApiResult, BlobId, Page, js_space, read_bounded};
use quick_cache::{Weighter, sync::Cache};
use ring::digest::{SHA256, digest};
use std::{path::PathBuf, sync::Arc};
use tokio::sync::{OnceCell, Semaphore};
use tokio::task::spawn_blocking;
use tokio::time::{Duration, timeout};

const CACHE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_COLD_READS: usize = 4096;
const READ_TIMEOUT: Duration = Duration::from_secs(30);
const BUSY: &str = "Grade data is busy. Please retry later.";

#[derive(Clone, Eq, Hash, PartialEq)]
struct CourseKey {
    id: BlobId,
    fingerprint: Vec<u8>,
}

#[derive(Clone)]
struct CourseWeight;

impl Weighter<CourseKey, Arc<Course>> for CourseWeight {
    fn weight(&self, _: &CourseKey, course: &Arc<Course>) -> u64 {
        course.weight()
    }
}

pub struct Store {
    directory: PathBuf,
    catalog: OnceCell<Catalog>,
    courses: Cache<CourseKey, Arc<Course>, CourseWeight>,
    cold_reads: Semaphore,
    workers: Arc<Semaphore>,
}

impl Store {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            directory,
            catalog: OnceCell::new(),
            courses: Cache::with_weighter(1024, CACHE_BYTES, CourseWeight),
            cold_reads: Semaphore::new(MAX_COLD_READS),
            workers: Arc::new(Semaphore::new(4)),
        }
    }

    pub async fn catalog(&self) -> ApiResult<&Catalog> {
        self.catalog
            .get_or_try_init(|| async {
                let path = self.directory.join("manifest.json");
                spawn_blocking(move || Catalog::parse(&read_bounded(&path, 8 * 1024 * 1024)?))
                    .await
                    .map_err(|_| "Could not load grade manifest")?
            })
            .await
    }

    pub async fn course(
        &self,
        prefix: &str,
        number: &str,
        page: Page,
        key: Option<String>,
    ) -> ApiResult<Option<String>> {
        let Some(id) = self.catalog().await?.course_id(prefix, number) else {
            return Ok(None);
        };
        let key = key
            .as_deref()
            .map(|value| value.trim_matches(js_space))
            .filter(|value| !value.is_empty())
            .ok_or("NEXT_PUBLIC_DATA_KEY is required to read course grades")?;
        let cache_key = CourseKey {
            id: id.clone(),
            fingerprint: digest(&SHA256, key.as_bytes()).as_ref().to_vec(),
        };
        if let Some(course) = self.courses.get(&cache_key) {
            return course.page(page).map(Some);
        }
        let _slot = self.cold_reads.try_acquire().map_err(|_| BUSY)?;
        let load = self.courses.get_or_insert_async(&cache_key, async {
            let permit = self
                .workers
                .clone()
                .acquire_owned()
                .await
                .map_err(|_| "Grade reader stopped")?;
            let directory = self.directory.clone();
            let id = id.clone();
            let key = key.to_owned();
            spawn_blocking(move || {
                let _permit = permit;
                Course::load(&directory, &id, &key).map(Arc::new)
            })
            .await
            .map_err(|_| "Could not read course grades")?
        });
        let course = timeout(READ_TIMEOUT, load).await.map_err(|_| BUSY)??;
        course.page(page).map(Some)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::time::Instant;

    #[tokio::test(start_paused = true)]
    async fn overload_bounds_waiting_and_releases_the_slot_after_timeout() {
        let mut store = Store::new(PathBuf::new());
        let manifest = br#"[{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.bin","tokens":[],
            "preview":{"prefix":"TEST","number":"1000","title":"Fixture"}}]"#;
        store.catalog = OnceCell::new_with(Some(Catalog::parse(manifest).unwrap()));
        store.cold_reads = Semaphore::new(1);
        store.workers = Arc::new(Semaphore::new(0));
        let page = Page {
            offset: 0,
            limit: 1,
        };
        let read = || store.course("TEST", "1000", page, Some("fixture".into()));

        let start = Instant::now();
        let full = store.cold_reads.acquire().await.unwrap();
        assert_eq!(read().await, Err(BUSY));
        assert_eq!(start.elapsed(), Duration::ZERO);
        drop(full);

        assert_eq!(read().await, Err(BUSY));
        assert_eq!(start.elapsed(), READ_TIMEOUT);
        store.workers.add_permits(1);
        assert_eq!(read().await, Err("Could not read grade data"));
    }
}
