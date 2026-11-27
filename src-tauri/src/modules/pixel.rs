//! Pixel detection: polls screen pixels and fires an action when a pixel
//! changes to the target colour.

use crate::engine::{Core, Ctx};
use crate::i18n::tr;
use crate::models::{now_ms, PixelAction, PixelStatus, PixelWatcher, TaskTarget, Trigger};
use crate::platform::{input, lock, screen};
use std::collections::HashMap;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

pub fn matches(color: [u8; 3], target: [u8; 3], tolerance: u8) -> bool {
    color
        .iter()
        .zip(target.iter())
        .all(|(a, b)| (*a as i16 - *b as i16).unsigned_abs() <= tolerance as u16)
}

struct WatchState {
    next_check: Instant,
    was_match: bool,
    last_fired: Option<Instant>,
    armed: bool,
}

pub fn start(core: Arc<Core>) {
    thread::Builder::new()
        .name("phantom-pixel".into())
        .spawn(move || {
            let mut states: HashMap<String, WatchState> = HashMap::new();
            loop {
                let watchers: Vec<PixelWatcher> = lock(&core.data)
                    .watchers
                    .iter()
                    .filter(|w| w.enabled)
                    .cloned()
                    .collect();
                if watchers.is_empty() {
                    states.clear();
                    thread::sleep(Duration::from_millis(300));
                    continue;
                }
                states.retain(|id, _| watchers.iter().any(|w| &w.id == id));
                let now = Instant::now();
                let mut next_wake = now + Duration::from_millis(250);

                for w in &watchers {
                    let st = states.entry(w.id.clone()).or_insert(WatchState {
                        next_check: now,
                        // Start "matched" so an already-matching pixel does not
                        // fire immediately: we wait for a real change.
                        was_match: true,
                        last_fired: None,
                        armed: true,
                    });
                    if now < st.next_check {
                        next_wake = next_wake.min(st.next_check);
                        continue;
                    }
                    let interval = Duration::from_millis(w.interval_ms.max(20) as u64);
                    st.next_check = now + interval;
                    next_wake = next_wake.min(st.next_check);

                    let Some(target) = screen::parse_hex(&w.color) else {
                        continue;
                    };
                    let color = screen::pixel(w.x, w.y);
                    let is_match = color.map(|c| matches(c, target, w.tolerance)).unwrap_or(false);
                    let first_seen = !lock(&core.pixel_status).contains_key(&w.id);
                    if first_seen {
                        st.was_match = is_match;
                    }
                    let cooldown_ok = st
                        .last_fired
                        .map(|t| t.elapsed() >= Duration::from_millis(w.cooldown_ms as u64))
                        .unwrap_or(true);
                    let fire = is_match && !st.was_match && st.armed && cooldown_ok;
                    st.was_match = is_match;

                    {
                        let mut status = lock(&core.pixel_status);
                        let entry = status.entry(w.id.clone()).or_insert(PixelStatus {
                            color: None,
                            matched: false,
                            last_fired: None,
                            fired_count: 0,
                        });
                        entry.color = color.map(screen::to_hex);
                        entry.matched = is_match;
                        if fire {
                            entry.last_fired = Some(now_ms());
                            entry.fired_count += 1;
                        }
                    }

                    if fire {
                        st.last_fired = Some(Instant::now());
                        if !w.rearm {
                            st.armed = false;
                            let id = w.id.clone();
                            let _ = core.mutate("", |d| {
                                if let Some(x) = d.watchers.iter_mut().find(|x| x.id == id) {
                                    x.enabled = false;
                                }
                                Ok(())
                            });
                        }
                        fire_action(&core, w);
                    }
                }
                let sleep = next_wake.saturating_duration_since(Instant::now());
                thread::sleep(sleep.max(Duration::from_millis(5)));
            }
        })
        .ok();
}

fn fire_action(core: &Arc<Core>, w: &PixelWatcher) {
    let lang = core.lang();
    let result = match &w.action {
        PixelAction::RunMacro { id } => core
            .start(TaskTarget::Macro { id: id.clone() }, Trigger::Pixel, None)
            .map(|_| ()),
        PixelAction::TypeTemplate { id } => core
            .start(TaskTarget::Template { id: id.clone() }, Trigger::Pixel, None)
            .map(|_| ()),
        PixelAction::Click { button } => {
            let (x, y, b) = (w.x, w.y, *button);
            core.spawn(
                TaskTarget::Pixel { id: w.id.clone() },
                w.name.clone(),
                Trigger::Pixel,
                None,
                Box::new(move |ctx: &Ctx| {
                    input::set_cursor(x, y);
                    if !input::click(b) {
                        return Err("input_blocked".into());
                    }
                    ctx.add(1);
                    Ok(())
                }),
            );
            Ok(())
        }
        PixelAction::PressKey { key, mods } => {
            let (k, m) = (*key, *mods);
            core.spawn(
                TaskTarget::Pixel { id: w.id.clone() },
                w.name.clone(),
                Trigger::Pixel,
                None,
                Box::new(move |ctx: &Ctx| {
                    input::set_mods(m, true);
                    let ok = input::press(k, true);
                    ctx.wait_ms(25);
                    input::press(k, false);
                    input::set_mods(m, false);
                    if !ok {
                        return Err("input_blocked".into());
                    }
                    ctx.add(1);
                    Ok(())
                }),
            );
            Ok(())
        }
        PixelAction::Notify => {
            core.spawn(
                TaskTarget::Pixel { id: w.id.clone() },
                w.name.clone(),
                Trigger::Pixel,
                None,
                Box::new(|ctx: &Ctx| {
                    ctx.add(1);
                    Ok(())
                }),
            );
            core.notify("info", format!("{}: {}", tr(&lang, "pixel_detected"), w.name));
            Ok(())
        }
    };
    if let Err(e) = result {
        core.notify("error", format!("{}: {}", w.name, tr(&lang, &e.to_string())));
    }
}
