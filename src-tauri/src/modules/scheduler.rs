//! Time-based execution of automations.

use crate::engine::Core;
use crate::i18n::tr;
use crate::models::{now_ms, Schedule, ScheduleTrigger, Trigger};
use chrono::{Datelike, Days, Local, NaiveTime, TimeZone};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

fn parse_time(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M").ok()
}

/// Next run strictly after `after` (epoch ms).
pub fn compute_next(t: &ScheduleTrigger, after: i64) -> Option<i64> {
    match t {
        ScheduleTrigger::Once { at } => (*at > after).then_some(*at),
        ScheduleTrigger::Interval { minutes } => Some(after + (*minutes).max(1) as i64 * 60_000),
        ScheduleTrigger::Daily { time, days } => {
            let tm = parse_time(time)?;
            let base = Local.timestamp_millis_opt(after).single()?.date_naive();
            for offset in 0..8u64 {
                let date = base.checked_add_days(Days::new(offset))?;
                let wd = date.weekday().num_days_from_monday() as u8;
                if !days.is_empty() && !days.contains(&wd) {
                    continue;
                }
                let local = Local.from_local_datetime(&date.and_time(tm)).earliest()?;
                let ms = local.timestamp_millis();
                if ms > after {
                    return Some(ms);
                }
            }
            None
        }
    }
}

/// Validates a schedule coming from the UI and fills `next_run`.
pub fn prepare(s: &mut Schedule) -> Result<(), &'static str> {
    if let ScheduleTrigger::Daily { time, .. } = &s.trigger {
        if parse_time(time).is_none() {
            return Err("invalid_time");
        }
    }
    let now = now_ms();
    s.next_run = compute_next(&s.trigger, now);
    if s.enabled && s.next_run.is_none() {
        return Err("schedule_in_past");
    }
    Ok(())
}

pub fn start(core: Arc<Core>) {
    // Runs missed while the app was closed are skipped, not replayed.
    let _ = core.mutate("", |d| {
        let now = now_ms();
        for s in d.schedules.iter_mut().filter(|s| s.enabled) {
            if s.next_run.map(|n| n < now - 60_000).unwrap_or(true) {
                s.next_run = compute_next(&s.trigger, now);
                if s.next_run.is_none() {
                    s.enabled = false;
                }
            }
        }
        Ok(())
    });

    thread::Builder::new()
        .name("phantom-scheduler".into())
        .spawn(move || loop {
            thread::sleep(Duration::from_millis(1000));
            let now = now_ms();
            let due: Vec<Schedule> = {
                let d = crate::platform::lock(&core.data);
                d.schedules
                    .iter()
                    .filter(|s| s.enabled && s.next_run.map(|n| n <= now).unwrap_or(false))
                    .cloned()
                    .collect()
            };
            if due.is_empty() {
                continue;
            }
            let _ = core.mutate("", |d| {
                for s in d.schedules.iter_mut() {
                    if due.iter().any(|x| x.id == s.id) {
                        s.last_run = Some(now);
                        s.next_run = compute_next(&s.trigger, now);
                        if s.next_run.is_none() {
                            s.enabled = false;
                        }
                    }
                }
                Ok(())
            });
            let lang = core.lang();
            for s in due {
                let limit = (s.stop_after_secs > 0).then_some(s.stop_after_secs as u64);
                match core.start(s.target.clone(), Trigger::Schedule, limit) {
                    Ok(_) => core.notify("info", format!("{}: {}", tr(&lang, "schedule_ran"), s.name)),
                    Err(e) => core.notify("error", format!("{}: {}", s.name, tr(&lang, &e.to_string()))),
                }
            }
        })
        .ok();
}
