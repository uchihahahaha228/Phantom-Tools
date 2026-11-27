//! Per-application profiles: automatic switching and import / export.

use crate::engine::Core;
use crate::error::{AppError, AppResult};
use crate::models::{new_id, now_ms, AppData, Macro, Profile};
use crate::platform::{lock, screen};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileFile {
    pub format: String,
    pub version: u32,
    pub profile: Profile,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroFile {
    pub format: String,
    pub version: u32,
    pub macros: Vec<Macro>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub format: String,
    pub version: u32,
    pub data: AppData,
}

pub const PROFILE_FORMAT: &str = "phantom-profile";
pub const MACRO_FORMAT: &str = "phantom-macros";
pub const BACKUP_FORMAT: &str = "phantom-backup";

pub fn unique_name(existing: &[String], base: &str) -> String {
    if !existing.iter().any(|n| n == base) {
        return base.to_string();
    }
    (2..)
        .map(|i| format!("{base} ({i})"))
        .find(|n| !existing.iter().any(|e| e == n))
        .unwrap_or_else(|| base.to_string())
}

pub fn read_profile(bytes: &[u8]) -> AppResult<Profile> {
    let f: ProfileFile = serde_json::from_slice(bytes).map_err(|_| AppError::code("invalid_file"))?;
    if f.format != PROFILE_FORMAT {
        return Err(AppError::code("invalid_file"));
    }
    let mut p = f.profile;
    p.id = new_id();
    p.created_at = now_ms();
    p.updated_at = now_ms();
    Ok(p)
}

pub fn read_macros(bytes: &[u8]) -> AppResult<Vec<Macro>> {
    let f: MacroFile = serde_json::from_slice(bytes).map_err(|_| AppError::code("invalid_file"))?;
    if f.format != MACRO_FORMAT {
        return Err(AppError::code("invalid_file"));
    }
    Ok(f.macros
        .into_iter()
        .map(|mut m| {
            m.id = new_id();
            m.hotkey = None; // avoid importing conflicting shortcuts
            m.created_at = now_ms();
            m.updated_at = now_ms();
            m.last_run = None;
            m.run_count = 0;
            m
        })
        .collect())
}

pub fn read_backup(bytes: &[u8]) -> AppResult<AppData> {
    let f: BackupFile = serde_json::from_slice(bytes).map_err(|_| AppError::code("invalid_file"))?;
    if f.format != BACKUP_FORMAT {
        return Err(AppError::code("invalid_file"));
    }
    let mut d = f.data;
    d.normalize();
    Ok(d)
}

/// Switches the active profile to the one bound to the foreground app.
pub fn start_autoswitch(core: Arc<Core>) {
    let own = std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()))
        .unwrap_or_default();
    thread::Builder::new()
        .name("phantom-profiles".into())
        .spawn(move || {
            let mut last_fg = String::new();
            loop {
                thread::sleep(Duration::from_millis(700));
                let (enabled, target, active) = {
                    let d = lock(&core.data);
                    if !d.settings.auto_switch_profiles {
                        (false, String::new(), String::new())
                    } else {
                        let fg = screen::foreground_process().unwrap_or_default();
                        if fg.eq_ignore_ascii_case(&own) || fg == last_fg {
                            (false, String::new(), String::new())
                        } else {
                            last_fg = fg.clone();
                            let matched = d
                                .profiles
                                .iter()
                                .find(|p| {
                                    p.process
                                        .as_deref()
                                        .map(|x| x.eq_ignore_ascii_case(&fg))
                                        .unwrap_or(false)
                                })
                                .map(|p| p.id.clone())
                                .unwrap_or_else(|| d.default_profile.clone());
                            (true, matched, d.active_profile.clone())
                        }
                    }
                };
                if enabled && target != active {
                    let ok = core
                        .mutate("", |d| {
                            d.active_profile = target.clone();
                            Ok(())
                        })
                        .is_ok();
                    if ok {
                        core.emit("profile-switched", target.clone());
                    }
                }
            }
        })
        .ok();
}
