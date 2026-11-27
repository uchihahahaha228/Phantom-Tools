//! Tauri commands exposed to the frontend.

use crate::dispatcher;
use crate::engine::Core;
use crate::error::{AppError, AppResult};
use crate::hotkeys::{self, Binding, HotkeyOwner};
use crate::models::*;
use crate::modules::profiles::{self as prof, BackupFile, MacroFile, ProfileFile};
use crate::modules::scheduler;
use crate::platform::hook::{self, CaptureMode};
use crate::platform::screen::{self, WindowInfo};
use crate::platform::{input, lock};
use crate::store::write_atomic;
use crate::tray;
use serde::Serialize;
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Manager, State, WebviewWindow};

type Core_<'a> = State<'a, Arc<Core>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    data: AppData,
    tasks: Vec<TaskInfo>,
    history: Vec<HistoryEntry>,
    recording: bool,
    quick_panel_visible: bool,
    version: String,
    data_dir: String,
}

#[tauri::command]
pub async fn app_ready(core: Core_<'_>, window: WebviewWindow) -> AppResult<()> {
    if window.label() != "main" {
        return Ok(());
    }
    let first = !core.ui_ready.swap(true, std::sync::atomic::Ordering::SeqCst);
    if first && !core.start_hidden.load(std::sync::atomic::Ordering::SeqCst) {
        window.show()?;
        window.set_focus()?;
    }
    Ok(())
}

#[tauri::command]
pub async fn get_bootstrap(core: Core_<'_>) -> AppResult<Bootstrap> {
    Ok(Bootstrap {
        data: core.snapshot(),
        tasks: core.tasks(),
        history: lock(&core.history).clone(),
        recording: core.recorder.is_active(),
        quick_panel_visible: core.quick_panel_visible(),
        version: core.app.package_info().version.to_string(),
        data_dir: core.store.dir().to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub async fn get_state(core: Core_<'_>) -> AppResult<AppData> {
    Ok(core.snapshot())
}

// ---- settings & hotkeys -----------------------------------------------------

#[tauri::command]
pub async fn update_settings(core: Core_<'_>, window: WebviewWindow, settings: Settings) -> AppResult<Settings> {
    let (old_lang, old_quick) = {
        let d = lock(&core.data);
        (d.settings.language.clone(), d.settings.quick_panel)
    };
    let saved = core.mutate(window.label(), |d| {
        let mut s = settings;
        // Shortcuts only change through `set_hotkey` (conflict checks).
        s.emergency_hotkey = d.settings.emergency_hotkey;
        s.record_hotkey = d.settings.record_hotkey;
        s.quick_panel_hotkey = d.settings.quick_panel_hotkey;
        d.settings = s.clone();
        Ok(s)
    })?;
    if saved.language != old_lang {
        tray::refresh_language(&core.app, &saved.language);
    }
    if saved.quick_panel != old_quick {
        core.set_quick_panel(saved.quick_panel);
    }
    Ok(saved)
}

fn hotkey_slot<'a>(d: &'a mut AppData, owner: &HotkeyOwner) -> AppResult<&'a mut Option<Hotkey>> {
    Ok(match owner {
        HotkeyOwner::EmergencyStop => &mut d.settings.emergency_hotkey,
        HotkeyOwner::RecordMacro => &mut d.settings.record_hotkey,
        HotkeyOwner::QuickPanel => &mut d.settings.quick_panel_hotkey,
        HotkeyOwner::AutoClicker => &mut d.active_mut().autoclicker.hotkey,
        HotkeyOwner::MultiClicker => &mut d.active_mut().multiclicker.hotkey,
        HotkeyOwner::KeyPresser => &mut d.active_mut().keypresser.hotkey,
        HotkeyOwner::Macro { id } => {
            &mut d
                .macros
                .iter_mut()
                .find(|m| &m.id == id)
                .ok_or(AppError::NotFound)?
                .hotkey
        }
        HotkeyOwner::Template { id } => {
            &mut d
                .templates
                .iter_mut()
                .find(|t| &t.id == id)
                .ok_or(AppError::NotFound)?
                .hotkey
        }
    })
}

/// Assigns a shortcut. If it is already used, nothing changes and the
/// conflicting binding is returned, unless `force` is set (reassign).
#[tauri::command]
pub async fn set_hotkey(
    core: Core_<'_>,
    owner: HotkeyOwner,
    hotkey: Option<Hotkey>,
    force: bool,
) -> AppResult<Option<Binding>> {
    if let Some(h) = &hotkey {
        hotkeys::validate(h).map_err(AppError::code)?;
        let conflict = hotkeys::conflict(&lock(&core.data), h, &owner);
        if let Some(c) = conflict {
            if !force {
                return Ok(Some(c));
            }
        }
    }
    core.mutate("", |d| {
        if let Some(h) = &hotkey {
            hotkeys::release(d, h);
        }
        *hotkey_slot(d, &owner)? = hotkey;
        Ok(())
    })?;
    Ok(None)
}

#[tauri::command]
pub async fn start_capture(mode: String) -> AppResult<()> {
    let m = match mode.as_str() {
        "hotkey" => CaptureMode::Hotkey,
        "key" => CaptureMode::Key,
        "point" => CaptureMode::Point,
        _ => return Err(AppError::code("invalid_mode")),
    };
    hook::cancel_capture();
    hook::begin_capture(m);
    Ok(())
}

#[tauri::command]
pub async fn cancel_capture() -> AppResult<()> {
    hook::cancel_capture();
    Ok(())
}

// ---- profiles -----------------------------------------------------------------

/// Saves module settings of a profile. Shortcuts are kept from the stored
/// profile: they are managed by `set_hotkey`.
#[tauri::command]
pub async fn save_profile(core: Core_<'_>, window: WebviewWindow, profile: Profile) -> AppResult<Profile> {
    core.mutate(window.label(), |d| {
        let existing = d
            .profiles
            .iter_mut()
            .find(|p| p.id == profile.id)
            .ok_or(AppError::NotFound)?;
        let mut p = profile;
        p.autoclicker.hotkey = existing.autoclicker.hotkey;
        p.multiclicker.hotkey = existing.multiclicker.hotkey;
        p.keypresser.hotkey = existing.keypresser.hotkey;
        p.created_at = existing.created_at;
        p.updated_at = now_ms();
        p.name = p.name.trim().to_string();
        if p.name.is_empty() {
            p.name = existing.name.clone();
        }
        p.process = p.process.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        p.points_sanity();
        *existing = p.clone();
        Ok(p)
    })
}

trait Sanity {
    fn points_sanity(&mut self);
}

impl Sanity for Profile {
    fn points_sanity(&mut self) {
        self.autoclicker.cps = self.autoclicker.cps.clamp(0.01, crate::modules::autoclicker::MAX_CPS);
        self.autoclicker.jitter_pct = self.autoclicker.jitter_pct.min(50);
        self.keypresser.jitter_pct = self.keypresser.jitter_pct.min(50);
        self.keypresser.interval_ms = self.keypresser.interval_ms.max(1);
        self.autoclicker.interval_ms = self.autoclicker.interval_ms.max(1);
    }
}

#[tauri::command]
pub async fn create_profile(core: Core_<'_>, name: String, copy_from: Option<String>) -> AppResult<Profile> {
    core.mutate("", |d| {
        let names: Vec<String> = d.profiles.iter().map(|p| p.name.clone()).collect();
        let mut p = match copy_from.and_then(|id| d.profiles.iter().find(|p| p.id == id).cloned()) {
            Some(src) => {
                let mut c = src;
                c.process = None;
                c
            }
            None => Profile::default(),
        };
        p.id = new_id();
        p.name = prof::unique_name(&names, name.trim());
        p.created_at = now_ms();
        p.updated_at = now_ms();
        // A new profile starts without module shortcuts if they would clash
        // with global ones; profile shortcuts only live while it is active.
        d.profiles.push(p.clone());
        Ok(p)
    })
}

#[tauri::command]
pub async fn delete_profile(core: Core_<'_>, id: String) -> AppResult<()> {
    core.mutate("", |d| {
        if d.profiles.len() <= 1 {
            return Err(AppError::code("last_profile"));
        }
        d.profiles.retain(|p| p.id != id);
        Ok(())
    })
}

#[tauri::command]
pub async fn set_active_profile(core: Core_<'_>, id: String) -> AppResult<()> {
    core.mutate("", |d| {
        if !d.profiles.iter().any(|p| p.id == id) {
            return Err(AppError::NotFound);
        }
        d.active_profile = id;
        Ok(())
    })
}

#[tauri::command]
pub async fn set_default_profile(core: Core_<'_>, id: String) -> AppResult<()> {
    core.mutate("", |d| {
        if !d.profiles.iter().any(|p| p.id == id) {
            return Err(AppError::NotFound);
        }
        d.default_profile = id;
        Ok(())
    })
}

#[tauri::command]
pub async fn export_profile(core: Core_<'_>, id: String, path: String) -> AppResult<()> {
    let p = lock(&core.data)
        .profiles
        .iter()
        .find(|p| p.id == id)
        .cloned()
        .ok_or(AppError::NotFound)?;
    let file = ProfileFile {
        format: prof::PROFILE_FORMAT.into(),
        version: 1,
        profile: p,
    };
    write_atomic(&PathBuf::from(path), &serde_json::to_vec_pretty(&file)?)
}

#[tauri::command]
pub async fn import_profile(core: Core_<'_>, path: String) -> AppResult<Profile> {
    let bytes = std::fs::read(&path)?;
    let mut p = prof::read_profile(&bytes)?;
    core.mutate("", |d| {
        let names: Vec<String> = d.profiles.iter().map(|p| p.name.clone()).collect();
        p.name = prof::unique_name(&names, &p.name);
        d.profiles.push(p.clone());
        Ok(p)
    })
}

#[tauri::command]
pub async fn export_backup(core: Core_<'_>, path: String) -> AppResult<()> {
    let file = BackupFile {
        format: prof::BACKUP_FORMAT.into(),
        version: 1,
        data: core.snapshot(),
    };
    write_atomic(&PathBuf::from(path), &serde_json::to_vec_pretty(&file)?)
}

#[tauri::command]
pub async fn import_backup(core: Core_<'_>, path: String) -> AppResult<()> {
    let bytes = std::fs::read(&path)?;
    let data = prof::read_backup(&bytes)?;
    core.emergency();
    let lang = data.settings.language.clone();
    core.mutate("", |d| {
        *d = data;
        Ok(())
    })?;
    tray::refresh_language(&core.app, &lang);
    Ok(())
}

// ---- macros -----------------------------------------------------------------------

#[tauri::command]
pub async fn save_macro(core: Core_<'_>, window: WebviewWindow, mut m: Macro) -> AppResult<Macro> {
    core.mutate(window.label(), |d| {
        m.name = m.name.trim().to_string();
        m.category = m.category.trim().to_string();
        m.speed = m.speed.clamp(0.1, 10.0);
        m.updated_at = now_ms();
        if let Some(existing) = d.macros.iter_mut().find(|x| x.id == m.id) {
            m.hotkey = existing.hotkey;
            m.created_at = existing.created_at;
            m.last_run = existing.last_run;
            m.run_count = existing.run_count;
            *existing = m.clone();
        } else {
            m.hotkey = None;
            m.created_at = now_ms();
            d.macros.push(m.clone());
        }
        Ok(m)
    })
}

#[tauri::command]
pub async fn delete_macro(core: Core_<'_>, id: String) -> AppResult<()> {
    core.stop_target(&TaskTarget::Macro { id: id.clone() });
    core.mutate("", |d| {
        d.macros.retain(|m| m.id != id);
        for s in &mut d.schedules {
            if s.target == (TaskTarget::Macro { id: id.clone() }) {
                s.enabled = false;
            }
        }
        for w in &mut d.watchers {
            if matches!(&w.action, PixelAction::RunMacro { id: x } if x == &id) {
                w.enabled = false;
            }
        }
        Ok(())
    })
}

#[tauri::command]
pub async fn duplicate_macro(core: Core_<'_>, id: String, suffix: String) -> AppResult<Macro> {
    core.mutate("", |d| {
        let src = d
            .macros
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or(AppError::NotFound)?;
        let names: Vec<String> = d.macros.iter().map(|m| m.name.clone()).collect();
        let now = now_ms();
        let m = Macro {
            id: new_id(),
            name: prof::unique_name(&names, &format!("{} {}", src.name, suffix)),
            hotkey: None,
            favorite: false,
            created_at: now,
            updated_at: now,
            last_run: None,
            run_count: 0,
            steps: src
                .steps
                .iter()
                .map(|s| MacroStep {
                    id: new_id(),
                    ..s.clone()
                })
                .collect(),
            ..src
        };
        d.macros.push(m.clone());
        Ok(m)
    })
}

#[tauri::command]
pub async fn export_macros(core: Core_<'_>, ids: Vec<String>, path: String) -> AppResult<()> {
    let macros: Vec<Macro> = lock(&core.data)
        .macros
        .iter()
        .filter(|m| ids.contains(&m.id))
        .cloned()
        .collect();
    if macros.is_empty() {
        return Err(AppError::NotFound);
    }
    let file = MacroFile {
        format: prof::MACRO_FORMAT.into(),
        version: 1,
        macros,
    };
    write_atomic(&PathBuf::from(path), &serde_json::to_vec_pretty(&file)?)
}

#[tauri::command]
pub async fn import_macros(core: Core_<'_>, path: String) -> AppResult<usize> {
    let bytes = std::fs::read(&path)?;
    let imported = prof::read_macros(&bytes)?;
    core.mutate("", |d| {
        let n = imported.len();
        for mut m in imported {
            let names: Vec<String> = d.macros.iter().map(|m| m.name.clone()).collect();
            m.name = prof::unique_name(&names, &m.name);
            d.macros.push(m);
        }
        Ok(n)
    })
}

#[tauri::command]
pub async fn start_recording(core: Core_<'_>) -> AppResult<()> {
    let moves = lock(&core.data).settings.record_mouse_moves;
    if !core.recorder.start(moves, true) {
        return Err(AppError::code("already_recording"));
    }
    core.emit("recording", json!({ "active": true, "events": 0 }));
    Ok(())
}

#[tauri::command]
pub async fn stop_recording(core: Core_<'_>, trim_ui_click: bool) -> AppResult<Vec<MacroStep>> {
    let steps = core.recorder.stop(trim_ui_click);
    core.emit("recording", json!({ "active": false, "events": steps.len() }));
    Ok(steps)
}

#[tauri::command]
pub async fn toggle_global_recording(core: Core_<'_>) -> AppResult<()> {
    dispatcher::toggle_recording(core.inner());
    Ok(())
}

// ---- templates -------------------------------------------------------------------

#[tauri::command]
pub async fn save_template(core: Core_<'_>, window: WebviewWindow, mut t: Template) -> AppResult<Template> {
    core.mutate(window.label(), |d| {
        t.name = t.name.trim().to_string();
        t.category = t.category.trim().to_string();
        t.repeat = t.repeat.max(1);
        t.updated_at = now_ms();
        if let Some(existing) = d.templates.iter_mut().find(|x| x.id == t.id) {
            t.hotkey = existing.hotkey;
            t.created_at = existing.created_at;
            *existing = t.clone();
        } else {
            t.hotkey = None;
            t.created_at = now_ms();
            d.templates.push(t.clone());
        }
        Ok(t)
    })
}

#[tauri::command]
pub async fn delete_template(core: Core_<'_>, id: String) -> AppResult<()> {
    core.stop_target(&TaskTarget::Template { id: id.clone() });
    core.mutate("", |d| {
        d.templates.retain(|t| t.id != id);
        for s in &mut d.schedules {
            if s.target == (TaskTarget::Template { id: id.clone() }) {
                s.enabled = false;
            }
        }
        for w in &mut d.watchers {
            if matches!(&w.action, PixelAction::TypeTemplate { id: x } if x == &id) {
                w.enabled = false;
            }
        }
        Ok(())
    })
}

#[tauri::command]
pub async fn duplicate_template(core: Core_<'_>, id: String, suffix: String) -> AppResult<Template> {
    core.mutate("", |d| {
        let src = d
            .templates
            .iter()
            .find(|t| t.id == id)
            .cloned()
            .ok_or(AppError::NotFound)?;
        let names: Vec<String> = d.templates.iter().map(|t| t.name.clone()).collect();
        let now = now_ms();
        let t = Template {
            id: new_id(),
            name: prof::unique_name(&names, &format!("{} {}", src.name, suffix)),
            hotkey: None,
            created_at: now,
            updated_at: now,
            ..src
        };
        d.templates.push(t.clone());
        Ok(t)
    })
}

// ---- scheduler -------------------------------------------------------------------

#[tauri::command]
pub async fn save_schedule(core: Core_<'_>, mut schedule: Schedule) -> AppResult<Schedule> {
    schedule.name = schedule.name.trim().to_string();
    scheduler::prepare(&mut schedule).map_err(AppError::code)?;
    core.mutate("", |d| {
        if let Some(existing) = d.schedules.iter_mut().find(|s| s.id == schedule.id) {
            schedule.created_at = existing.created_at;
            schedule.last_run = existing.last_run;
            *existing = schedule.clone();
        } else {
            schedule.created_at = now_ms();
            d.schedules.push(schedule.clone());
        }
        Ok(schedule)
    })
}

#[tauri::command]
pub async fn delete_schedule(core: Core_<'_>, id: String) -> AppResult<()> {
    core.mutate("", |d| {
        d.schedules.retain(|s| s.id != id);
        Ok(())
    })
}

// ---- pixel detection -----------------------------------------------------------

#[tauri::command]
pub async fn save_watcher(core: Core_<'_>, mut watcher: PixelWatcher) -> AppResult<PixelWatcher> {
    let rgb = screen::parse_hex(&watcher.color).ok_or(AppError::code("invalid_color"))?;
    watcher.color = screen::to_hex(rgb);
    watcher.name = watcher.name.trim().to_string();
    watcher.interval_ms = watcher.interval_ms.clamp(20, 60_000);
    core.pixel_status
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&watcher.id);
    core.mutate("", |d| {
        if let Some(existing) = d.watchers.iter_mut().find(|w| w.id == watcher.id) {
            watcher.created_at = existing.created_at;
            *existing = watcher.clone();
        } else {
            watcher.created_at = now_ms();
            d.watchers.push(watcher.clone());
        }
        Ok(watcher)
    })
}

#[tauri::command]
pub async fn delete_watcher(core: Core_<'_>, id: String) -> AppResult<()> {
    lock(&core.pixel_status).remove(&id);
    core.mutate("", |d| {
        d.watchers.retain(|w| w.id != id);
        Ok(())
    })
}

#[tauri::command]
pub async fn get_pixel_status(core: Core_<'_>) -> AppResult<HashMap<String, PixelStatus>> {
    Ok(lock(&core.pixel_status).clone())
}

#[tauri::command]
pub async fn read_pixel(x: i32, y: i32) -> AppResult<Option<String>> {
    Ok(screen::pixel(x, y).map(screen::to_hex))
}

// ---- tasks ----------------------------------------------------------------------

#[tauri::command]
pub async fn toggle_task(core: Core_<'_>, target: TaskTarget, trigger: Trigger) -> AppResult<bool> {
    core.inner().toggle(target, trigger)
}

#[tauri::command]
pub async fn start_task(core: Core_<'_>, target: TaskTarget, trigger: Trigger) -> AppResult<u64> {
    core.inner().start(target, trigger, None)
}

#[tauri::command]
pub async fn stop_task(core: Core_<'_>, id: u64) -> AppResult<()> {
    core.stop_task(id);
    Ok(())
}

#[tauri::command]
pub async fn stop_all(core: Core_<'_>) -> AppResult<()> {
    core.emergency();
    Ok(())
}

#[tauri::command]
pub async fn get_tasks(core: Core_<'_>) -> AppResult<Vec<TaskInfo>> {
    Ok(core.tasks())
}

// ---- history & stats --------------------------------------------------------------

#[tauri::command]
pub async fn get_history(core: Core_<'_>) -> AppResult<Vec<HistoryEntry>> {
    Ok(lock(&core.history).clone())
}

#[tauri::command]
pub async fn clear_history(core: Core_<'_>) -> AppResult<()> {
    lock(&core.history).clear();
    core.store.save_history(&[])?;
    core.emit("history-cleared", ());
    Ok(())
}

#[tauri::command]
pub async fn save_cps_result(core: Core_<'_>, window: WebviewWindow, mut result: CpsResult) -> AppResult<CpsResult> {
    result.id = new_id();
    result.at = now_ms();
    core.mutate(window.label(), |d| {
        d.cps_results.push(result.clone());
        Ok(result)
    })
}

#[tauri::command]
pub async fn clear_cps_results(core: Core_<'_>) -> AppResult<()> {
    core.mutate("", |d| {
        d.cps_results.clear();
        Ok(())
    })
}

// ---- system -------------------------------------------------------------------

#[tauri::command]
pub async fn get_cursor_pos() -> AppResult<Point> {
    Ok(input::cursor_pos())
}

#[tauri::command]
pub async fn set_self_guard(enabled: bool) -> AppResult<()> {
    screen::SELF_GUARD.store(enabled, std::sync::atomic::Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub async fn list_windows() -> AppResult<Vec<WindowInfo>> {
    Ok(screen::list_windows())
}

#[tauri::command]
pub async fn set_quick_panel(core: Core_<'_>, visible: bool) -> AppResult<()> {
    core.set_quick_panel(visible);
    core.mutate("", |d| {
        d.settings.quick_panel = visible;
        Ok(())
    })
}

#[tauri::command]
pub async fn show_main_window(core: Core_<'_>) -> AppResult<()> {
    core.show_main();
    Ok(())
}

#[tauri::command]
pub async fn open_data_dir(core: Core_<'_>) -> AppResult<()> {
    std::process::Command::new("explorer").arg(core.store.dir()).spawn()?;
    Ok(())
}

#[tauri::command]
pub async fn quit_app(core: Core_<'_>) -> AppResult<()> {
    core.emergency();
    core.app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn hide_window(window: WebviewWindow) -> AppResult<()> {
    window.hide()?;
    Ok(())
}
