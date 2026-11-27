//! Application core: shared state, persistence, task engine and events.

use crate::error::{AppError, AppResult};
use crate::hotkeys;
use crate::i18n::tr;
use crate::models::*;
use crate::modules::macros::Recorder;
use crate::modules::{autoclicker, keypresser, macros, multiclicker, typer};
use crate::platform::{hook, input, lock};
use crate::store::{Store, HISTORY_CAP};
use serde::Serialize;
use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

// ---------------------------------------------------------------------------
// Task context handed to every automation
// ---------------------------------------------------------------------------

pub struct Ctx {
    cancel: Arc<AtomicBool>,
    counter: Arc<AtomicU64>,
    deadline: Option<Instant>,
}

impl Ctx {
    pub fn cancelled(&self) -> bool {
        self.cancel.load(SeqCst) || self.deadline.map(|d| Instant::now() >= d).unwrap_or(false)
    }

    /// Precise wait: coarse sleeps first, then yields and spins for the last
    /// fraction of a millisecond. Returns false if the task was cancelled.
    pub fn wait_until(&self, deadline: Instant) -> bool {
        loop {
            if self.cancelled() {
                return false;
            }
            let now = Instant::now();
            if now >= deadline {
                return true;
            }
            let rem = deadline - now;
            if rem > Duration::from_micros(2500) {
                thread::sleep((rem - Duration::from_micros(1500)).min(Duration::from_millis(15)));
            } else if rem > Duration::from_micros(400) {
                thread::sleep(Duration::ZERO);
            } else {
                std::hint::spin_loop();
            }
        }
    }

    pub fn wait_ms(&self, ms: u64) -> bool {
        if ms == 0 {
            return !self.cancelled();
        }
        self.wait_until(Instant::now() + Duration::from_millis(ms))
    }

    pub fn add(&self, n: u64) {
        self.counter.fetch_add(n, SeqCst);
    }

    /// Waits (max 1.5 s) until the user has released Ctrl/Alt/Shift/Win, so
    /// typed text is not turned into shortcuts by a still-held hotkey.
    pub fn wait_modifiers_released(&self) {
        let until = Instant::now() + Duration::from_millis(1500);
        while hook::current_mods() != 0 && Instant::now() < until && !self.cancelled() {
            thread::sleep(Duration::from_millis(10));
        }
    }
}

struct Running {
    info: TaskInfo,
    cancel: Arc<AtomicBool>,
    counter: Arc<AtomicU64>,
}

pub type Job = Box<dyn FnOnce(&Ctx) -> Result<(), String> + Send + 'static>;

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

pub struct Core {
    pub app: AppHandle,
    pub store: Store,
    pub data: Mutex<AppData>,
    pub history: Mutex<Vec<HistoryEntry>>,
    tasks: Mutex<HashMap<u64, Running>>,
    next_task: AtomicU64,
    pub recorder: Recorder,
    pub pixel_status: Mutex<HashMap<String, PixelStatus>>,
    pub start_hidden: AtomicBool,
    /// Set once the main window's frontend has rendered.
    pub ui_ready: AtomicBool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DataChanged {
    origin: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Toast {
    pub kind: String,
    pub message: String,
}

impl Core {
    pub fn new(app: AppHandle, store: Store, data: AppData, history: Vec<HistoryEntry>) -> Self {
        Self {
            app,
            store,
            data: Mutex::new(data),
            history: Mutex::new(history),
            tasks: Mutex::new(HashMap::new()),
            next_task: AtomicU64::new(1),
            recorder: Recorder::default(),
            pixel_status: Mutex::new(HashMap::new()),
            start_hidden: AtomicBool::new(false),
            ui_ready: AtomicBool::new(false),
        }
    }

    pub fn snapshot(&self) -> AppData {
        lock(&self.data).clone()
    }

    pub fn lang(&self) -> String {
        lock(&self.data).settings.language.clone()
    }

    /// Applies a mutation, persists it, refreshes hook tables and notifies
    /// every window except `origin` (which already has the new state).
    pub fn mutate<T>(&self, origin: &str, f: impl FnOnce(&mut AppData) -> AppResult<T>) -> AppResult<T> {
        let (out, snapshot) = {
            let mut d = lock(&self.data);
            let out = f(&mut d)?;
            d.normalize();
            (out, d.clone())
        };
        self.store.save_data(&snapshot)?;
        self.apply_bindings_from(&snapshot);
        let _ = self.app.emit(
            "data-changed",
            DataChanged {
                origin: origin.to_string(),
            },
        );
        Ok(out)
    }

    pub fn apply_bindings(&self) {
        let snapshot = self.snapshot();
        self.apply_bindings_from(&snapshot);
    }

    fn apply_bindings_from(&self, d: &AppData) {
        hook::set_hotkeys(hotkeys::table(d));
        let p = d.active();
        let map = p
            .remap
            .mappings
            .iter()
            .filter(|m| m.enabled)
            .filter_map(|m| m.from.map(|f| (f, m.to)))
            .filter(|(f, _)| {
                *f != InputKey::Mouse {
                    button: MouseButton::Left,
                }
            })
            .collect();
        hook::set_remaps(p.remap.enabled, map);
    }

    // ---- events / notifications ------------------------------------------

    pub fn emit<S: Serialize + Clone>(&self, event: &str, payload: S) {
        let _ = self.app.emit(event, payload);
    }

    fn main_window_focused(&self) -> bool {
        self.app
            .get_webview_window("main")
            .map(|w| w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false))
            .unwrap_or(false)
    }

    /// In-app toast when the window is in front, system notification otherwise.
    pub fn notify(&self, kind: &str, message: String) {
        if self.main_window_focused() {
            self.emit(
                "toast",
                Toast {
                    kind: kind.into(),
                    message,
                },
            );
            return;
        }
        let enabled = lock(&self.data).settings.notifications;
        if enabled {
            let _ = self.app.notification().builder().title("Phantom").body(message).show();
        }
    }

    // ---- tasks --------------------------------------------------------------

    pub fn tasks(&self) -> Vec<TaskInfo> {
        let t = lock(&self.tasks);
        let mut v: Vec<TaskInfo> = t
            .values()
            .map(|r| {
                let mut i = r.info.clone();
                i.actions = r.counter.load(SeqCst);
                i
            })
            .collect();
        v.sort_by_key(|i| i.id);
        v
    }

    fn emit_tasks(&self) {
        self.emit("tasks", self.tasks());
    }

    pub fn is_running(&self, target: &TaskTarget) -> bool {
        lock(&self.tasks).values().any(|r| &r.info.target == target)
    }

    pub fn stop_target(&self, target: &TaskTarget) -> bool {
        let mut found = false;
        for r in lock(&self.tasks).values() {
            if &r.info.target == target {
                r.cancel.store(true, SeqCst);
                found = true;
            }
        }
        found
    }

    pub fn stop_task(&self, id: u64) {
        if let Some(r) = lock(&self.tasks).get(&id) {
            r.cancel.store(true, SeqCst);
        }
    }

    /// Emergency stop: cancels everything, stops recording and capture and
    /// releases any input that may be stuck down.
    pub fn emergency(&self) {
        let had_tasks = {
            let t = lock(&self.tasks);
            for r in t.values() {
                r.cancel.store(true, SeqCst);
            }
            !t.is_empty()
        };
        hook::cancel_capture();
        let was_recording = self.recorder.is_active();
        if was_recording {
            self.recorder.abort();
            self.emit("recording", serde_json::json!({ "active": false, "events": 0 }));
        }
        thread::sleep(Duration::from_millis(30));
        input::release_everything();
        self.emit("emergency", ());
        if had_tasks || was_recording {
            self.notify("warning", tr(&self.lang(), "emergency"));
        }
    }

    /// Starts the target, or stops it if it is already running.
    pub fn toggle(self: &Arc<Self>, target: TaskTarget, trigger: Trigger) -> AppResult<bool> {
        if self.stop_target(&target) {
            return Ok(false);
        }
        self.start(target, trigger, None)?;
        Ok(true)
    }

    /// Builds the job for a target from the current configuration and runs it.
    pub fn start(self: &Arc<Self>, target: TaskTarget, trigger: Trigger, max_secs: Option<u64>) -> AppResult<u64> {
        if self.is_running(&target) {
            return Err(AppError::code("already_running"));
        }
        let d = self.snapshot();
        let lang = d.settings.language.clone();
        let (name, job): (String, Job) = match &target {
            TaskTarget::AutoClicker => {
                let cfg = d.active().autoclicker.clone();
                if cfg.location == LocationMode::Fixed && cfg.points.is_empty() {
                    return Err(AppError::code("no_points"));
                }
                (
                    tr(&lang, "autoclicker"),
                    Box::new(move |ctx: &Ctx| autoclicker::run(ctx, &cfg)) as Job,
                )
            }
            TaskTarget::MultiClicker => {
                let cfg = d.active().multiclicker.clone();
                if cfg.points.is_empty() {
                    return Err(AppError::code("no_points"));
                }
                (
                    tr(&lang, "multiclicker"),
                    Box::new(move |ctx: &Ctx| multiclicker::run(ctx, &cfg)) as Job,
                )
            }
            TaskTarget::KeyPresser => {
                let cfg = d.active().keypresser.clone();
                if cfg.key.is_none() {
                    return Err(AppError::code("no_key"));
                }
                (
                    tr(&lang, "keypresser"),
                    Box::new(move |ctx: &Ctx| keypresser::run(ctx, &cfg)) as Job,
                )
            }
            TaskTarget::Macro { id } => {
                let m = d
                    .macros
                    .iter()
                    .find(|m| &m.id == id)
                    .cloned()
                    .ok_or(AppError::NotFound)?;
                if m.steps.iter().all(|s| !s.enabled) {
                    return Err(AppError::code("empty_macro"));
                }
                let name = m.name.clone();
                let from_hotkey = trigger == Trigger::Hotkey;
                (
                    name,
                    Box::new(move |ctx: &Ctx| macros::play(ctx, &m, from_hotkey)) as Job,
                )
            }
            TaskTarget::Template { id } => {
                let t = d
                    .templates
                    .iter()
                    .find(|t| &t.id == id)
                    .cloned()
                    .ok_or(AppError::NotFound)?;
                if t.text.is_empty() {
                    return Err(AppError::code("empty_template"));
                }
                (t.name.clone(), Box::new(move |ctx: &Ctx| typer::run(ctx, &t)) as Job)
            }
            TaskTarget::Pixel { .. } => return Err(AppError::code("invalid_target")),
        };
        Ok(self.spawn(target, name, trigger, max_secs, job))
    }

    pub fn spawn(
        self: &Arc<Self>,
        target: TaskTarget,
        name: String,
        trigger: Trigger,
        max_secs: Option<u64>,
        job: Job,
    ) -> u64 {
        let id = self.next_task.fetch_add(1, SeqCst);
        let cancel = Arc::new(AtomicBool::new(false));
        let counter = Arc::new(AtomicU64::new(0));
        let info = TaskInfo {
            id,
            kind: target.kind(),
            target: target.clone(),
            name,
            trigger,
            started_at: now_ms(),
            actions: 0,
        };
        lock(&self.tasks).insert(
            id,
            Running {
                info: info.clone(),
                cancel: cancel.clone(),
                counter: counter.clone(),
            },
        );
        self.emit_tasks();

        let core = self.clone();
        let spawned = thread::Builder::new().name(format!("phantom-task-{id}")).spawn(move || {
            let ctx = Ctx {
                cancel: cancel.clone(),
                counter: counter.clone(),
                deadline: max_secs
                    .filter(|s| *s > 0)
                    .map(|s| Instant::now() + Duration::from_secs(s)),
            };
            let result = match catch_unwind(AssertUnwindSafe(|| job(&ctx))) {
                Ok(r) => r,
                Err(_) => Err("internal_error".to_string()),
            };
            let (outcome, error) = match result {
                Err(e) => (Outcome::Failed, Some(e)),
                Ok(()) if cancel.load(SeqCst) => (Outcome::Stopped, None),
                Ok(()) => (Outcome::Completed, None),
            };
            core.finish(id, outcome, error);
        });
        if spawned.is_err() {
            self.finish(id, Outcome::Failed, Some("thread_spawn_failed".into()));
        }
        id
    }

    fn finish(&self, id: u64, outcome: Outcome, error: Option<String>) {
        let Some(r) = lock(&self.tasks).remove(&id) else { return };
        let ended = now_ms();
        let entry = HistoryEntry {
            id: new_id(),
            kind: r.info.kind,
            name: r.info.name.clone(),
            trigger: r.info.trigger,
            started_at: r.info.started_at,
            ended_at: ended,
            duration_ms: (ended - r.info.started_at).max(0) as u64,
            actions: r.counter.load(SeqCst),
            outcome,
            error: error.clone(),
        };
        let snapshot = {
            let mut h = lock(&self.history);
            h.push(entry.clone());
            if h.len() > HISTORY_CAP {
                let cut = h.len() - HISTORY_CAP;
                h.drain(0..cut);
            }
            h.clone()
        };
        let _ = self.store.save_history(&snapshot);

        if let TaskTarget::Macro { id } = &r.info.target {
            let id = id.clone();
            let _ = self.mutate("", |d| {
                if let Some(m) = d.macros.iter_mut().find(|m| m.id == id) {
                    m.last_run = Some(r.info.started_at);
                    m.run_count = m.run_count.saturating_add(1);
                }
                Ok(())
            });
        }
        if let Some(e) = error {
            let msg = format!("{}: {}", r.info.name, tr(&self.lang(), &e));
            self.notify("error", msg);
        }
        self.emit("history", entry);
        self.emit_tasks();
    }

    /// Periodically pushes live action counters while something runs.
    pub fn start_ticker(self: &Arc<Self>) {
        let core = self.clone();
        thread::Builder::new()
            .name("phantom-ticker".into())
            .spawn(move || loop {
                thread::sleep(Duration::from_millis(250));
                if !lock(&core.tasks).is_empty() {
                    core.emit_tasks();
                }
            })
            .ok();
    }

    // ---- windows -------------------------------------------------------------

    pub fn show_main(&self) {
        if let Some(w) = self.app.get_webview_window("main") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }

    pub fn set_quick_panel(&self, visible: bool) {
        let Some(w) = self.app.get_webview_window("quick") else {
            return;
        };
        if !visible {
            let _ = w.hide();
            return;
        }
        if let (Ok(Some(m)), Ok(size)) = (w.primary_monitor(), w.outer_size()) {
            let pos = m.position();
            let ms = m.size();
            let x = pos.x + ms.width as i32 - size.width as i32 - 28;
            let y = pos.y + ms.height as i32 - size.height as i32 - 84;
            let _ = w.set_position(tauri::PhysicalPosition::new(x.max(pos.x), y.max(pos.y)));
        }
        let _ = w.show();
    }

    pub fn quick_panel_visible(&self) -> bool {
        self.app
            .get_webview_window("quick")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false)
    }
}
