//! Local JSON persistence with atomic writes.

use crate::error::AppResult;
use crate::models::{now_ms, AppData, HistoryEntry};
use std::fs;
use std::path::{Path, PathBuf};

pub const HISTORY_CAP: usize = 2000;

pub struct Store {
    dir: PathBuf,
}

impl Store {
    pub fn new(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        Self { dir }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn data_path(&self) -> PathBuf {
        self.dir.join("data.json")
    }

    fn history_path(&self) -> PathBuf {
        self.dir.join("history.json")
    }

    pub fn load_data(&self) -> AppData {
        let mut data = read_json::<AppData>(&self.data_path()).unwrap_or_default();
        data.normalize();
        data
    }

    pub fn save_data(&self, data: &AppData) -> AppResult<()> {
        write_atomic(&self.data_path(), &serde_json::to_vec_pretty(data)?)
    }

    pub fn load_history(&self) -> Vec<HistoryEntry> {
        let mut h = read_json::<Vec<HistoryEntry>>(&self.history_path()).unwrap_or_default();
        if h.len() > HISTORY_CAP {
            let cut = h.len() - HISTORY_CAP;
            h.drain(0..cut);
        }
        h
    }

    pub fn save_history(&self, history: &[HistoryEntry]) -> AppResult<()> {
        write_atomic(&self.history_path(), &serde_json::to_vec(history)?)
    }
}

/// Reads a JSON file. A corrupt file is moved aside (never silently deleted).
fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    let bytes = fs::read(path).ok()?;
    match serde_json::from_slice(&bytes) {
        Ok(v) => Some(v),
        Err(_) => {
            let backup = path.with_extension(format!("corrupt-{}.json", now_ms()));
            let _ = fs::rename(path, backup);
            None
        }
    }
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}
