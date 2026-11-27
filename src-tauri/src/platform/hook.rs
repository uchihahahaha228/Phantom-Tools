//! Low-level keyboard and mouse hooks (WH_KEYBOARD_LL / WH_MOUSE_LL).
//!
//! The hooks run on a dedicated thread with its own message loop, so global
//! hotkeys keep working while the app is minimized or hidden in the tray.
//! The callbacks only do O(1) work and forward events through a channel;
//! everything else happens on the dispatcher thread.

use super::input::{self, TAG};
use super::lock;
use crate::hotkeys::HotkeyOwner;
use crate::models::{Hotkey, InputKey, MouseButton, MOD_ALT, MOD_CTRL, MOD_SHIFT, MOD_WIN};
use std::collections::{HashMap, HashSet};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering::SeqCst};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::Instant;
use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::{GetCurrentThread, GetCurrentThreadId, SetThreadPriority};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx, HC_ACTION,
    KBDLLHOOKSTRUCT, MSG, MSLLHOOKSTRUCT, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP,
    WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEHWHEEL, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_RBUTTONDOWN, WM_RBUTTONUP,
    WM_SYSKEYDOWN, WM_XBUTTONDOWN, WM_XBUTTONUP,
};

const VK_ESCAPE: u16 = 0x1B;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaptureMode {
    /// A hotkey: modifiers + a non-modifier key or Middle/X1/X2.
    Hotkey,
    /// A single key or mouse button (modifiers allowed, left button excluded).
    Key,
    /// A screen point picked with a left click.
    Point,
}

#[derive(Debug, Clone)]
pub enum CaptureResult {
    Hotkey(Hotkey),
    Key(InputKey),
    Point { x: i32, y: i32 },
    Cancelled,
}

#[derive(Debug, Clone, Copy)]
pub enum RecKind {
    KeyDown(u16),
    KeyUp(u16),
    MouseDown(MouseButton, i32, i32),
    MouseUp(MouseButton, i32, i32),
    Move(i32, i32),
    Wheel(i32, bool),
}

#[derive(Debug, Clone, Copy)]
pub struct RecEvent {
    pub t: Instant,
    pub kind: RecKind,
}

pub enum HookEvent {
    HotkeyDown(HotkeyOwner, u8),
    HotkeyUp(HotkeyOwner),
    Captured(CaptureMode, CaptureResult),
    Recorded(RecEvent),
}

struct Shared {
    tx: Mutex<Sender<HookEvent>>,
    hotkeys: RwLock<HashMap<Hotkey, HotkeyOwner>>,
    hotkeys_enabled: AtomicBool,
    remaps: RwLock<HashMap<InputKey, Option<InputKey>>>,
    remap_enabled: AtomicBool,
    capture: Mutex<Option<CaptureMode>>,
    capture_active: AtomicBool,
    recording: AtomicBool,
    record_moves: AtomicBool,
    /// Bits: 0 LCtrl 1 RCtrl 2 LAlt 3 RAlt 4 LShift 5 RShift 6 LWin 7 RWin
    mod_bits: AtomicU8,
    key_down: [AtomicBool; 256],
    /// Keys/buttons that triggered a hotkey and are still held.
    held_hotkeys: Mutex<HashMap<InputKey, HotkeyOwner>>,
    /// Release events that must be swallowed because the press was.
    swallow_up: Mutex<HashSet<InputKey>>,
    /// Remap sources currently held -> injected target (so a release always
    /// matches the press even if the mapping changed meanwhile).
    remap_held: Mutex<HashMap<InputKey, InputKey>>,
    thread_id: AtomicU32,
}

static SHARED: OnceLock<Shared> = OnceLock::new();

fn shared() -> Option<&'static Shared> {
    SHARED.get()
}

fn emit(s: &Shared, ev: HookEvent) {
    let _ = lock(&s.tx).send(ev);
}

fn mod_bit(vk: u16) -> Option<u8> {
    match vk {
        0xA2 => Some(1 << 0),
        0xA3 => Some(1 << 1),
        0xA4 => Some(1 << 2),
        0xA5 => Some(1 << 3),
        0xA0 => Some(1 << 4),
        0xA1 => Some(1 << 5),
        0x5B => Some(1 << 6),
        0x5C => Some(1 << 7),
        // Generic codes (only seen from some software / remappers)
        0x10 => Some(1 << 4),
        0x11 => Some(1 << 0),
        0x12 => Some(1 << 2),
        _ => None,
    }
}

fn mods_from_bits(b: u8) -> u8 {
    let mut m = 0;
    if b & 0b0000_0011 != 0 {
        m |= MOD_CTRL;
    }
    if b & 0b0000_1100 != 0 {
        m |= MOD_ALT;
    }
    if b & 0b0011_0000 != 0 {
        m |= MOD_SHIFT;
    }
    if b & 0b1100_0000 != 0 {
        m |= MOD_WIN;
    }
    m
}

/// Modifiers currently held (as seen by the hook).
pub fn current_mods() -> u8 {
    shared().map(|s| mods_from_bits(s.mod_bits.load(SeqCst))).unwrap_or(0)
}

fn finish_capture(s: &Shared, mode: CaptureMode, res: CaptureResult) {
    *lock(&s.capture) = None;
    s.capture_active.store(false, SeqCst);
    emit(s, HookEvent::Captured(mode, res));
}

/// Common logic for keyboard keys and mouse buttons. Returns true to swallow.
fn handle_button(s: &Shared, key: InputKey, down: bool, repeat: bool, rec: Option<RecKind>) -> bool {
    let is_mod = matches!(key, InputKey::Key { vk } if mod_bit(vk).is_some());

    // 1. Capture sessions (hotkey / key / point picking)
    if s.capture_active.load(SeqCst) {
        let mode = *lock(&s.capture);
        if let Some(mode) = mode {
            if down && !repeat {
                let mods = current_mods();
                let esc = key == (InputKey::Key { vk: VK_ESCAPE });
                let result = match mode {
                    CaptureMode::Hotkey => match key {
                        _ if esc && mods == 0 => Some(CaptureResult::Cancelled),
                        InputKey::Key { .. } if is_mod => None,
                        InputKey::Mouse {
                            button: MouseButton::Left | MouseButton::Right,
                        } => None,
                        k => Some(CaptureResult::Hotkey(Hotkey { mods, key: k })),
                    },
                    CaptureMode::Key => match key {
                        _ if esc => Some(CaptureResult::Cancelled),
                        InputKey::Mouse {
                            button: MouseButton::Left,
                        } => None,
                        k => Some(CaptureResult::Key(k)),
                    },
                    CaptureMode::Point => None, // handled in the mouse hook
                };
                if let Some(r) = result {
                    lock(&s.swallow_up).insert(key);
                    finish_capture(s, mode, r);
                    return true;
                }
                if mode == CaptureMode::Point && esc {
                    lock(&s.swallow_up).insert(key);
                    finish_capture(s, mode, CaptureResult::Cancelled);
                    return true;
                }
            }
        }
    }

    if !down && lock(&s.swallow_up).remove(&key) {
        return true;
    }

    // 2. Hotkeys
    if !down {
        if let Some(owner) = lock(&s.held_hotkeys).remove(&key) {
            emit(s, HookEvent::HotkeyUp(owner));
            return true;
        }
    } else if !is_mod && s.hotkeys_enabled.load(SeqCst) {
        if repeat && lock(&s.held_hotkeys).contains_key(&key) {
            return true; // swallow auto-repeat of a held hotkey
        }
        let mods = current_mods();
        let found = s
            .hotkeys
            .read()
            .ok()
            .and_then(|m| m.get(&Hotkey { mods, key }).cloned());
        if let Some(owner) = found {
            lock(&s.held_hotkeys).insert(key, owner.clone());
            emit(s, HookEvent::HotkeyDown(owner, mods));
            return true;
        }
    }

    // 3. Remapping
    let mut effective = Some(key);
    let mut swallow = false;
    if s.remap_enabled.load(SeqCst) {
        if down {
            let target = s.remaps.read().ok().and_then(|m| m.get(&key).copied());
            if let Some(target) = target {
                swallow = true;
                effective = target;
                if let Some(t) = target {
                    if !repeat {
                        lock(&s.remap_held).insert(key, t);
                    }
                    input::press(t, true);
                }
            }
        }
    }
    if !down {
        if let Some(t) = lock(&s.remap_held).remove(&key) {
            input::press(t, false);
            swallow = true;
            effective = Some(t);
        } else if s.remap_enabled.load(SeqCst) {
            if let Ok(m) = s.remaps.read() {
                if let Some(target) = m.get(&key) {
                    swallow = true;
                    effective = *target;
                }
            }
        }
    }

    // 4. Macro recording (records what applications actually receive)
    if s.recording.load(SeqCst) && !repeat {
        if let Some(eff) = effective {
            let kind = match (eff, rec) {
                (InputKey::Key { vk }, _) => Some(if down { RecKind::KeyDown(vk) } else { RecKind::KeyUp(vk) }),
                (InputKey::Mouse { button }, Some(RecKind::MouseDown(_, x, y)))
                | (InputKey::Mouse { button }, Some(RecKind::MouseUp(_, x, y))) => Some(if down {
                    RecKind::MouseDown(button, x, y)
                } else {
                    RecKind::MouseUp(button, x, y)
                }),
                (InputKey::Mouse { button }, _) => {
                    let p = input::cursor_pos();
                    Some(if down {
                        RecKind::MouseDown(button, p.x, p.y)
                    } else {
                        RecKind::MouseUp(button, p.x, p.y)
                    })
                }
            };
            if let Some(kind) = kind {
                emit(
                    s,
                    HookEvent::Recorded(RecEvent {
                        t: Instant::now(),
                        kind,
                    }),
                );
            }
        }
    }

    swallow
}

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        if let Some(s) = shared() {
            let k = &*(lparam as *const KBDLLHOOKSTRUCT);
            if k.dwExtraInfo != TAG && k.vkCode < 256 {
                let vk = k.vkCode as u16;
                let msg = wparam as u32;
                let down = msg == WM_KEYDOWN as u32 || msg == WM_SYSKEYDOWN as u32;
                if let Some(bit) = mod_bit(vk) {
                    if down {
                        s.mod_bits.fetch_or(bit, SeqCst);
                    } else {
                        s.mod_bits.fetch_and(!bit, SeqCst);
                    }
                }
                let was_down = s.key_down[vk as usize].swap(down, SeqCst);
                let repeat = down && was_down;
                if handle_button(s, InputKey::Key { vk }, down, repeat, None) {
                    return 1;
                }
            }
        }
    }
    CallNextHookEx(null_mut(), code, wparam, lparam)
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        if let Some(s) = shared() {
            let m = &*(lparam as *const MSLLHOOKSTRUCT);
            if m.dwExtraInfo != TAG && handle_mouse(s, wparam as u32, m) {
                return 1;
            }
        }
    }
    CallNextHookEx(null_mut(), code, wparam, lparam)
}

fn handle_mouse(s: &Shared, msg: u32, m: &MSLLHOOKSTRUCT) -> bool {
    let (x, y) = (m.pt.x, m.pt.y);
    let hi = ((m.mouseData as u32) >> 16) as u16;
    let (button, down) = if msg == WM_LBUTTONDOWN as u32 {
        (MouseButton::Left, true)
    } else if msg == WM_LBUTTONUP as u32 {
        (MouseButton::Left, false)
    } else if msg == WM_RBUTTONDOWN as u32 {
        (MouseButton::Right, true)
    } else if msg == WM_RBUTTONUP as u32 {
        (MouseButton::Right, false)
    } else if msg == WM_MBUTTONDOWN as u32 {
        (MouseButton::Middle, true)
    } else if msg == WM_MBUTTONUP as u32 {
        (MouseButton::Middle, false)
    } else if msg == WM_XBUTTONDOWN as u32 || msg == WM_XBUTTONUP as u32 {
        let b = if hi == 1 { MouseButton::X1 } else { MouseButton::X2 };
        (b, msg == WM_XBUTTONDOWN as u32)
    } else {
        if s.recording.load(SeqCst) {
            let kind = if msg == WM_MOUSEMOVE as u32 {
                if s.record_moves.load(SeqCst) {
                    Some(RecKind::Move(x, y))
                } else {
                    None
                }
            } else if msg == WM_MOUSEWHEEL as u32 || msg == WM_MOUSEHWHEEL as u32 {
                let delta = (hi as i16) as i32;
                Some(RecKind::Wheel(delta, msg == WM_MOUSEHWHEEL as u32))
            } else {
                None
            };
            if let Some(kind) = kind {
                emit(
                    s,
                    HookEvent::Recorded(RecEvent {
                        t: Instant::now(),
                        kind,
                    }),
                );
            }
        }
        return false;
    };

    let key = InputKey::Mouse { button };

    // Point picking: left click selects, right click cancels.
    if down && s.capture_active.load(SeqCst) {
        let mode = *lock(&s.capture);
        if mode == Some(CaptureMode::Point) {
            match button {
                MouseButton::Left => {
                    lock(&s.swallow_up).insert(key);
                    finish_capture(s, CaptureMode::Point, CaptureResult::Point { x, y });
                    return true;
                }
                MouseButton::Right => {
                    lock(&s.swallow_up).insert(key);
                    finish_capture(s, CaptureMode::Point, CaptureResult::Cancelled);
                    return true;
                }
                _ => {}
            }
        }
    }

    let rec = Some(if down {
        RecKind::MouseDown(button, x, y)
    } else {
        RecKind::MouseUp(button, x, y)
    });
    handle_button(s, key, down, false, rec)
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// Installs both hooks on a dedicated thread.
pub fn start(tx: Sender<HookEvent>) {
    let state = Shared {
        tx: Mutex::new(tx),
        hotkeys: RwLock::new(HashMap::new()),
        hotkeys_enabled: AtomicBool::new(true),
        remaps: RwLock::new(HashMap::new()),
        remap_enabled: AtomicBool::new(false),
        capture: Mutex::new(None),
        capture_active: AtomicBool::new(false),
        recording: AtomicBool::new(false),
        record_moves: AtomicBool::new(false),
        mod_bits: AtomicU8::new(0),
        key_down: std::array::from_fn(|_| AtomicBool::new(false)),
        held_hotkeys: Mutex::new(HashMap::new()),
        swallow_up: Mutex::new(HashSet::new()),
        remap_held: Mutex::new(HashMap::new()),
        thread_id: AtomicU32::new(0),
    };
    if SHARED.set(state).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("phantom-input-hook".into())
        .spawn(|| unsafe {
            if let Some(s) = shared() {
                s.thread_id.store(GetCurrentThreadId(), SeqCst);
            }
            // THREAD_PRIORITY_TIME_CRITICAL: hooks must answer fast.
            SetThreadPriority(GetCurrentThread(), 15);
            let module = GetModuleHandleW(null());
            let kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), module, 0);
            let ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), module, 0);
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            if !kb.is_null() {
                UnhookWindowsHookEx(kb);
            }
            if !ms.is_null() {
                UnhookWindowsHookEx(ms);
            }
        })
        .expect("failed to start input hook thread");
}

pub fn set_hotkeys(map: HashMap<Hotkey, HotkeyOwner>) {
    if let Some(s) = shared() {
        if let Ok(mut w) = s.hotkeys.write() {
            *w = map;
        }
    }
}

pub fn set_remaps(enabled: bool, map: HashMap<InputKey, Option<InputKey>>) {
    if let Some(s) = shared() {
        if let Ok(mut w) = s.remaps.write() {
            *w = map;
        }
        s.remap_enabled.store(enabled, SeqCst);
    }
}

pub fn begin_capture(mode: CaptureMode) {
    if let Some(s) = shared() {
        *lock(&s.capture) = Some(mode);
        s.capture_active.store(true, SeqCst);
    }
}

/// Cancels an ongoing capture. Returns true if one was active.
pub fn cancel_capture() -> bool {
    if let Some(s) = shared() {
        let mode = lock(&s.capture).take();
        s.capture_active.store(false, SeqCst);
        if let Some(mode) = mode {
            emit(s, HookEvent::Captured(mode, CaptureResult::Cancelled));
            return true;
        }
    }
    false
}

pub fn set_recording(on: bool, moves: bool) {
    if let Some(s) = shared() {
        s.record_moves.store(moves, SeqCst);
        s.recording.store(on, SeqCst);
    }
}
