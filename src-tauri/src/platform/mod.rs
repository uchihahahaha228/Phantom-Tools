//! Native Windows layer: input injection, low-level hooks and screen queries.
//! Phantom only uses documented user-mode Win32 APIs (SendInput, WH_*_LL hooks,
//! GetPixel). No process injection and no drivers.

pub mod hook;
pub mod input;
pub mod screen;

use std::sync::{Mutex, MutexGuard};

/// Locks a mutex, recovering from poisoning (a panicking worker must never
/// take the input hook down with it).
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}
