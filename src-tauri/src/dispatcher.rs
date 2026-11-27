//! Consumes events produced by the input hook and turns them into actions.

use crate::engine::Core;
use crate::hotkeys::HotkeyOwner;
use crate::i18n::tr;
use crate::models::*;
use crate::platform::hook::{CaptureMode, CaptureResult, HookEvent};
use crate::platform::{input, lock, screen};
use serde_json::json;
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

pub fn start(core: Arc<Core>, rx: Receiver<HookEvent>) {
    thread::Builder::new()
        .name("phantom-dispatcher".into())
        .spawn(move || {
            let mut last_emit = Instant::now();
            for ev in rx {
                match ev {
                    HookEvent::HotkeyDown(owner, mods) => {
                        if mods & (MOD_ALT | MOD_WIN) != 0 {
                            // Stops Alt from focusing menu bars / Win from opening Start.
                            input::key_tap(input::VK_MASK);
                        }
                        on_hotkey(&core, owner, true);
                    }
                    HookEvent::HotkeyUp(owner) => on_hotkey(&core, owner, false),
                    HookEvent::Captured(mode, res) => emit_capture(&core, mode, res),
                    HookEvent::Recorded(e) => {
                        let n = core.recorder.push(e);
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            last_emit = Instant::now();
                            core.emit("recording", json!({ "active": true, "events": n }));
                        }
                    }
                }
            }
        })
        .expect("failed to start dispatcher");
}

fn emit_capture(core: &Core, mode: CaptureMode, res: CaptureResult) {
    let mode = match mode {
        CaptureMode::Hotkey => "hotkey",
        CaptureMode::Key => "key",
        CaptureMode::Point => "point",
    };
    let result = match res {
        CaptureResult::Hotkey(h) => json!({ "type": "hotkey", "hotkey": h }),
        CaptureResult::Key(k) => json!({ "type": "key", "key": k }),
        CaptureResult::Point { x, y } => {
            let color = screen::pixel(x, y).map(screen::to_hex);
            json!({ "type": "point", "x": x, "y": y, "color": color })
        }
        CaptureResult::Cancelled => json!({ "type": "cancelled" }),
    };
    core.emit("capture", json!({ "mode": mode, "result": result }));
}

fn report(core: &Core, r: Result<impl Sized, crate::error::AppError>) {
    if let Err(e) = r {
        let lang = core.lang();
        core.notify("error", tr(&lang, &e.to_string()));
    }
}

fn hold_or_toggle(core: &Arc<Core>, target: TaskTarget, activation: Activation, down: bool) {
    match (activation, down) {
        (Activation::Hold, true) => {
            if !core.is_running(&target) {
                report(core, core.start(target, Trigger::Hotkey, None));
            }
        }
        (Activation::Hold, false) => {
            core.stop_target(&target);
        }
        (Activation::Toggle, true) => report(core, core.toggle(target, Trigger::Hotkey)),
        (Activation::Toggle, false) => {}
    }
}

fn on_hotkey(core: &Arc<Core>, owner: HotkeyOwner, down: bool) {
    let (ac, kp) = {
        let d = lock(&core.data);
        let p = d.active();
        (p.autoclicker.activation, p.keypresser.activation)
    };
    match owner {
        HotkeyOwner::AutoClicker => hold_or_toggle(core, TaskTarget::AutoClicker, ac, down),
        HotkeyOwner::KeyPresser => hold_or_toggle(core, TaskTarget::KeyPresser, kp, down),
        _ if !down => {}
        HotkeyOwner::EmergencyStop => core.emergency(),
        HotkeyOwner::RecordMacro => toggle_recording(core),
        HotkeyOwner::QuickPanel => {
            let visible = !core.quick_panel_visible();
            core.set_quick_panel(visible);
        }
        HotkeyOwner::MultiClicker => report(core, core.toggle(TaskTarget::MultiClicker, Trigger::Hotkey)),
        HotkeyOwner::Macro { id } => report(core, core.toggle(TaskTarget::Macro { id }, Trigger::Hotkey)),
        HotkeyOwner::Template { id } => report(core, core.toggle(TaskTarget::Template { id }, Trigger::Hotkey)),
    }
}

/// Global record shortcut. A recording started here is saved as a new
/// library macro; one started from the Macro Studio goes back to the editor.
pub fn toggle_recording(core: &Arc<Core>) {
    let lang = core.lang();
    if core.recorder.is_active() {
        let from_ui = core.recorder.from_ui();
        let steps = core.recorder.stop(false);
        if from_ui {
            core.emit(
                "recording",
                json!({ "active": false, "events": steps.len(), "steps": steps }),
            );
            core.show_main();
            return;
        }
        core.emit("recording", json!({ "active": false, "events": steps.len() }));
        if steps.is_empty() {
            core.notify("warning", tr(&lang, "recording_empty"));
            return;
        }
        let name = format!(
            "{} {}",
            tr(&lang, "recorded_macro"),
            chrono::Local::now().format("%d/%m %H:%M")
        );
        let m = Macro {
            name,
            steps,
            ..Default::default()
        };
        let id = m.id.clone();
        let saved = core.mutate("", |d| {
            d.macros.push(m);
            Ok(())
        });
        if saved.is_ok() {
            core.emit("macro-recorded", id);
            core.notify("success", tr(&lang, "recording_saved"));
        }
    } else {
        let moves = lock(&core.data).settings.record_mouse_moves;
        if core.recorder.start(moves, false) {
            core.emit("recording", json!({ "active": true, "events": 0 }));
            core.notify("info", tr(&lang, "recording_started"));
        }
    }
}
