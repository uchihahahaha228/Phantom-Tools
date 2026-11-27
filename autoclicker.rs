use super::{jitter, should_stop};
use crate::engine::Ctx;
use crate::models::{AutoClickerConfig, ClickType, LocationMode, TimingMode};
use crate::platform::{input, screen};
use std::time::{Duration, Instant};

pub const MAX_CPS: f64 = 2500.0;

pub fn run(ctx: &Ctx, cfg: &AutoClickerConfig) -> Result<(), String> {
    let period = match cfg.timing {
        TimingMode::Cps => 1.0 / cfg.cps.clamp(0.01, MAX_CPS),
        TimingMode::Interval => (cfg.interval_ms.max(1) as f64) / 1000.0,
    };
    // A press can never be longer than 80% of the period.
    let hold = Duration::from_secs_f64((cfg.hold_ms as f64 / 1000.0).min(period * 0.8));
    let started = Instant::now();
    let mut next = started;
    let mut clicks: u64 = 0;
    let mut point_idx = 0usize;

    loop {
        if ctx.cancelled() {
            break;
        }
        let blocked = cfg.location == LocationMode::Cursor && screen::guard_blocks_click();
        if blocked {
            // Keep the rhythm but do not click on Phantom itself.
            next += Duration::from_secs_f64(period);
            if Instant::now() > next {
                next = Instant::now();
            }
            if !ctx.wait_until(next) {
                break;
            }
            continue;
        }
        if cfg.location == LocationMode::Fixed {
            if cfg.points.is_empty() {
                return Err("no_points".into());
            }
            let p = cfg.points[point_idx % cfg.points.len()];
            point_idx += 1;
            input::set_cursor(p.x, p.y);
        }

        let presses = if cfg.click_type == ClickType::Double { 2 } else { 1 };
        if hold.is_zero() {
            let ok = if presses == 2 {
                input::double_click(cfg.button)
            } else {
                input::click(cfg.button)
            };
            if !ok {
                return Err("input_blocked".into());
            }
        } else {
            for _ in 0..presses {
                input::mouse_button(cfg.button, true);
                let held = ctx.wait_until(Instant::now() + hold);
                input::mouse_button(cfg.button, false);
                if !held {
                    break;
                }
            }
        }
        clicks += 1;
        ctx.add(1);

        if should_stop(cfg.stop, clicks, cfg.stop_count, started, cfg.stop_secs) {
            break;
        }
        next += Duration::from_secs_f64(jitter(period, cfg.jitter_pct).max(0.0002));
        let now = Instant::now();
        // If the system stalled, resynchronise instead of bursting to catch up.
        if now > next + Duration::from_secs_f64(period * 4.0) {
            next = now;
        }
        if !ctx.wait_until(next) {
            break;
        }
    }
    Ok(())
}
