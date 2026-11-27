//! Macro recording (from hook events) and playback.

use crate::engine::Ctx;
use crate::models::{InputKey, Macro, MacroAction, MacroStep, MouseButton, Point};
use crate::modules::typer;
use crate::platform::hook::{self, RecEvent, RecKind};
use crate::platform::{input, lock};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::Mutex;
use std::time::{Duration, Instant};

// ---------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------

#[derive(Default)]
struct RecState {
    started: Option<Instant>,
    events: Vec<RecEvent>,
    last_move: Option<Instant>,
}

#[derive(Default)]
pub struct Recorder {
    active: AtomicBool,
    /// Started from the Macro Studio (steps go back to the editor) rather
    /// than from the global shortcut (steps become a new library macro).
    from_ui: AtomicBool,
    state: Mutex<RecState>,
}

const MOVE_THROTTLE: Duration = Duration::from_millis(12);
const MAX_EVENTS: usize = 50_000;

impl Recorder {
    pub fn is_active(&self) -> bool {
        self.active.load(SeqCst)
    }

    pub fn from_ui(&self) -> bool {
        self.from_ui.load(SeqCst)
    }

    pub fn start(&self, record_moves: bool, from_ui: bool) -> bool {
        if self.active.swap(true, SeqCst) {
            return false;
        }
        self.from_ui.store(from_ui, SeqCst);
        *lock(&self.state) = RecState {
            started: Some(Instant::now()),
            ..Default::default()
        };
        hook::set_recording(true, record_moves);
        true
    }

    /// Stores an event. Mouse moves are thinned out to keep macros editable.
    pub fn push(&self, ev: RecEvent) -> usize {
        if !self.is_active() {
            return 0;
        }
        let mut st = lock(&self.state);
        if st.events.len() >= MAX_EVENTS {
            return st.events.len();
        }
        if let RecKind::Move(..) = ev.kind {
            if let Some(last) = st.last_move {
                if ev.t.saturating_duration_since(last) < MOVE_THROTTLE {
                    // Keep only the latest position inside the throttle window.
                    if let Some(prev) = st.events.last_mut() {
                        if matches!(prev.kind, RecKind::Move(..)) {
                            *prev = ev;
                            return st.events.len();
                        }
                    }
                }
            }
            st.last_move = Some(ev.t);
        }
        st.events.push(ev);
        st.events.len()
    }

    pub fn abort(&self) {
        hook::set_recording(false, false);
        self.active.store(false, SeqCst);
        *lock(&self.state) = RecState::default();
    }

    /// Stops and converts the captured events into editable steps.
    /// `trim_ui_click` removes the final left click (the "Stop" button press).
    pub fn stop(&self, trim_ui_click: bool) -> Vec<MacroStep> {
        hook::set_recording(false, false);
        if !self.active.swap(false, SeqCst) {
            return vec![];
        }
        let st = std::mem::take(&mut *lock(&self.state));
        let started = st.started.unwrap_or_else(Instant::now);
        convert(st.events, started, trim_ui_click)
    }
}

fn near(a: (i32, i32), b: (i32, i32)) -> bool {
    (a.0 - b.0).abs() <= 3 && (a.1 - b.1).abs() <= 3
}

fn convert(mut events: Vec<RecEvent>, started: Instant, trim_ui_click: bool) -> Vec<MacroStep> {
    if trim_ui_click {
        if let Some(i) = events
            .iter()
            .rposition(|e| matches!(e.kind, RecKind::MouseDown(MouseButton::Left, _, _)))
        {
            events.truncate(i);
        }
    }

    // Drop releases whose press happened before the recording started.
    let mut pressed: HashSet<InputKey> = HashSet::new();
    let mut evs: Vec<RecEvent> = Vec::with_capacity(events.len());
    for e in events {
        let keep = match e.kind {
            RecKind::KeyDown(vk) => {
                pressed.insert(InputKey::Key { vk });
                true
            }
            RecKind::KeyUp(vk) => pressed.remove(&InputKey::Key { vk }),
            RecKind::MouseDown(b, _, _) => {
                pressed.insert(InputKey::Mouse { button: b });
                true
            }
            RecKind::MouseUp(b, _, _) => pressed.remove(&InputKey::Mouse { button: b }),
            _ => true,
        };
        if keep {
            evs.push(e);
        }
    }

    let mut steps: Vec<MacroStep> = Vec::new();
    let mut last = started;
    let mut i = 0;
    while i < evs.len() {
        let e = evs[i];
        let gap = e.t.saturating_duration_since(last).as_millis() as u32;
        if gap > 0 && !steps.is_empty() {
            steps.push(MacroStep::new(MacroAction::Delay { ms: gap }));
        }
        last = e.t;
        let next = evs.get(i + 1).copied();
        let action = match e.kind {
            RecKind::KeyDown(vk) => match next {
                Some(n) if matches!(n.kind, RecKind::KeyUp(v) if v == vk) => {
                    i += 1;
                    last = n.t;
                    let hold = n.t.saturating_duration_since(e.t).as_millis().min(5000) as u32;
                    MacroAction::KeyTap {
                        key: InputKey::Key { vk },
                        mods: 0,
                        hold_ms: hold,
                    }
                }
                _ => MacroAction::KeyDown {
                    key: InputKey::Key { vk },
                },
            },
            RecKind::KeyUp(vk) => MacroAction::KeyUp {
                key: InputKey::Key { vk },
            },
            RecKind::MouseDown(b, x, y) => match next {
                Some(n) if matches!(n.kind, RecKind::MouseUp(nb, nx, ny) if nb == b && near((x, y), (nx, ny))) => {
                    i += 1;
                    last = n.t;
                    MacroAction::Click {
                        button: b,
                        pos: Some(Point { x, y }),
                        double: false,
                    }
                }
                _ => MacroAction::MouseDown {
                    button: b,
                    pos: Some(Point { x, y }),
                },
            },
            RecKind::MouseUp(b, x, y) => MacroAction::MouseUp {
                button: b,
                pos: Some(Point { x, y }),
            },
            RecKind::Move(x, y) => MacroAction::Move { x, y },
            RecKind::Wheel(delta, horizontal) => {
                let notches = delta / 120;
                let amount = if notches == 0 { delta.signum() } else { notches };
                MacroAction::Scroll { amount, horizontal }
            }
        };
        steps.push(MacroStep::new(action));
        i += 1;
    }

    // Never leave something pressed at the end of a macro.
    for k in pressed {
        let action = match k {
            InputKey::Key { .. } => MacroAction::KeyUp { key: k },
            InputKey::Mouse { button } => MacroAction::MouseUp { button, pos: None },
        };
        steps.push(MacroStep::new(action));
    }
    steps
}

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

fn check(ok: bool) -> Result<(), String> {
    if ok {
        Ok(())
    } else {
        Err("input_blocked".into())
    }
}

fn scaled(ms: u32, speed: f64) -> u64 {
    ((ms as f64) / speed).round() as u64
}

/// Executes one step. Returns Ok(false) when the task was cancelled.
fn exec(ctx: &Ctx, a: &MacroAction, speed: f64, held: &mut Vec<InputKey>, iteration: u32) -> Result<bool, String> {
    match a {
        MacroAction::KeyTap { key, mods, hold_ms } => {
            if *mods != 0 {
                input::set_mods(*mods, true);
            }
            let ok = input::press(*key, true);
            let cont = if *hold_ms > 0 {
                ctx.wait_ms(scaled(*hold_ms, speed))
            } else {
                true
            };
            input::press(*key, false);
            if *mods != 0 {
                input::set_mods(*mods, false);
            }
            check(ok)?;
            ctx.add(1);
            return Ok(cont);
        }
        MacroAction::KeyDown { key } => {
            check(input::press(*key, true))?;
            held.push(*key);
        }
        MacroAction::KeyUp { key } => {
            input::press(*key, false);
            held.retain(|k| k != key);
        }
        MacroAction::Click { button, pos, double } => {
            if let Some(p) = pos {
                input::set_cursor(p.x, p.y);
            }
            check(if *double {
                input::double_click(*button)
            } else {
                input::click(*button)
            })?;
        }
        MacroAction::MouseDown { button, pos } => {
            if let Some(p) = pos {
                input::set_cursor(p.x, p.y);
            }
            check(input::mouse_button(*button, true))?;
            held.push(InputKey::Mouse { button: *button });
        }
        MacroAction::MouseUp { button, pos } => {
            if let Some(p) = pos {
                input::set_cursor(p.x, p.y);
            }
            input::mouse_button(*button, false);
            held.retain(|k| *k != InputKey::Mouse { button: *button });
        }
        MacroAction::Move { x, y } => input::set_cursor(*x, *y),
        MacroAction::Scroll { amount, horizontal } => check(input::scroll(*amount, *horizontal))?,
        MacroAction::Delay { ms } => return Ok(ctx.wait_ms(scaled(*ms, speed))),
        MacroAction::Text { text } => {
            for c in typer::expand(text, iteration).chars() {
                if ctx.cancelled() {
                    return Ok(false);
                }
                check(input::type_char(c))?;
                if !ctx.wait_ms(3) {
                    return Ok(false);
                }
            }
        }
    }
    ctx.add(1);
    Ok(!ctx.cancelled())
}

fn run_steps(ctx: &Ctx, m: &Macro, held: &mut Vec<InputKey>) -> Result<(), String> {
    let speed = (m.speed as f64).clamp(0.1, 10.0);
    let mut iteration: u32 = 0;
    loop {
        iteration += 1;
        for step in m.steps.iter().filter(|s| s.enabled) {
            if ctx.cancelled() || !exec(ctx, &step.action, speed, held, iteration)? {
                return Ok(());
            }
        }
        if m.loops != 0 && iteration >= m.loops {
            return Ok(());
        }
        if !ctx.wait_ms(scaled(m.loop_delay_ms, speed)) {
            return Ok(());
        }
    }
}

pub fn play(ctx: &Ctx, m: &Macro, from_hotkey: bool) -> Result<(), String> {
    if from_hotkey {
        ctx.wait_modifiers_released();
    }
    let mut held: Vec<InputKey> = Vec::new();
    let result = run_steps(ctx, m, &mut held);
    for k in held.into_iter().rev() {
        input::press(k, false);
    }
    result
}
