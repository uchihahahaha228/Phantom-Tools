use super::{jitter, should_stop};
use crate::engine::Ctx;
use crate::models::KeyPresserConfig;
use crate::platform::{input, screen};
use std::time::{Duration, Instant};

pub fn run(ctx: &Ctx, cfg: &KeyPresserConfig) -> Result<(), String> {
    let key = cfg.key.ok_or("no_key")?;
    let period = (cfg.interval_ms.max(1) as f64) / 1000.0;
    let hold = Duration::from_secs_f64((cfg.hold_ms as f64 / 1000.0).min(period * 0.9));
    let started = Instant::now();
    let mut next = started;
    let mut count = 0u64;

    loop {
        if ctx.cancelled() {
            break;
        }
        if screen::guard_blocks() {
            next += Duration::from_secs_f64(period);
            if Instant::now() > next {
                next = Instant::now();
            }
            if !ctx.wait_until(next) {
                break;
            }
            continue;
        }
        if cfg.mods != 0 {
            input::set_mods(cfg.mods, true);
        }
        if !input::press(key, true) {
            input::set_mods(cfg.mods, false);
            return Err("input_blocked".into());
        }
        let completed = if hold.is_zero() {
            true
        } else {
            ctx.wait_until(Instant::now() + hold)
        };
        input::press(key, false);
        if cfg.mods != 0 {
            input::set_mods(cfg.mods, false);
        }
        count += 1;
        ctx.add(1);
        if !completed || should_stop(cfg.stop, count, cfg.stop_count, started, cfg.stop_secs) {
            break;
        }
        next += Duration::from_secs_f64(jitter(period, cfg.jitter_pct).max(0.001));
        let now = Instant::now();
        if now > next + Duration::from_secs_f64(period * 4.0) {
            next = now;
        }
        if !ctx.wait_until(next) {
            break;
        }
    }
    Ok(())
}
