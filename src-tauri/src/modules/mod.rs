pub mod autoclicker;
pub mod keypresser;
pub mod macros;
pub mod multiclicker;
pub mod pixel;
pub mod profiles;
pub mod scheduler;
pub mod typer;

use crate::models::StopMode;
use std::time::{Duration, Instant};

/// Shared stop-condition check for repeating modules.
pub fn should_stop(stop: StopMode, count: u64, stop_count: u64, started: Instant, stop_secs: u64) -> bool {
    match stop {
        StopMode::Infinite => false,
        StopMode::Count => count >= stop_count.max(1),
        StopMode::Duration => started.elapsed() >= Duration::from_secs(stop_secs.max(1)),
    }
}

/// Applies ±`pct`% random jitter to a period.
pub fn jitter(base: f64, pct: u8) -> f64 {
    if pct == 0 {
        return base;
    }
    let j = (pct.min(50) as f64) / 100.0;
    base * (1.0 + (fastrand::f64() * 2.0 - 1.0) * j)
}
