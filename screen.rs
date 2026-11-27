//! Screen, window and clipboard queries.

use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM, POINT};
use windows_sys::Win32::Graphics::Gdi::{GetDC, GetPixel, ReleaseDC};
use windows_sys::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetCursorPos, GetForegroundWindow, WindowFromPoint, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
};

use std::sync::atomic::{AtomicBool, Ordering};

const CF_UNICODETEXT: u32 = 13;

/// When enabled, the auto clicker and key presser skip events while a Phantom
/// window is in the foreground (so they never click their own Stop button).
/// The CPS tester turns it off to measure the auto clicker.
pub static SELF_GUARD: AtomicBool = AtomicBool::new(true);

/// For keyboard automation: blocks while a Phantom window has the focus.
pub fn guard_blocks() -> bool {
    SELF_GUARD.load(Ordering::Relaxed) && foreground_is_self()
}

/// For clicks: blocks only while the cursor is over a Phantom window.
pub fn guard_blocks_click() -> bool {
    SELF_GUARD.load(Ordering::Relaxed) && cursor_over_self()
}

pub fn cursor_over_self() -> bool {
    unsafe {
        let mut p = POINT { x: 0, y: 0 };
        if GetCursorPos(&mut p) == 0 {
            return false;
        }
        let h = WindowFromPoint(p);
        if h.is_null() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, &mut pid);
        pid == std::process::id()
    }
}

pub fn foreground_is_self() -> bool {
    unsafe {
        let h = GetForegroundWindow();
        if h.is_null() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, &mut pid);
        pid == std::process::id()
    }
}
const CLR_INVALID: u32 = 0xFFFF_FFFF;

/// Reads one screen pixel (physical coordinates). Returns RGB.
pub fn pixel(x: i32, y: i32) -> Option<[u8; 3]> {
    unsafe {
        let dc = GetDC(null_mut());
        if dc.is_null() {
            return None;
        }
        let c = GetPixel(dc, x, y) as u32;
        ReleaseDC(null_mut(), dc);
        if c == CLR_INVALID {
            return None;
        }
        Some([(c & 0xFF) as u8, ((c >> 8) & 0xFF) as u8, ((c >> 16) & 0xFF) as u8])
    }
}

pub fn to_hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

pub fn parse_hex(s: &str) -> Option<[u8; 3]> {
    let s = s.trim().trim_start_matches('#');
    if s.len() != 6 {
        return None;
    }
    let v = u32::from_str_radix(s, 16).ok()?;
    Some([(v >> 16) as u8, (v >> 8) as u8, v as u8])
}

unsafe fn process_name(hwnd: HWND) -> Option<(u32, String)> {
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == 0 {
        return None;
    }
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if handle.is_null() {
        return None;
    }
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len);
    CloseHandle(handle);
    if ok == 0 {
        return None;
    }
    let path = String::from_utf16_lossy(&buf[..len as usize]);
    let name = path.rsplit('\\').next().unwrap_or(&path).to_string();
    Some((pid, name))
}

/// Executable name of the foreground window (e.g. "game.exe").
pub fn foreground_process() -> Option<String> {
    unsafe {
        let h = GetForegroundWindow();
        if h.is_null() {
            return None;
        }
        process_name(h).map(|(_, n)| n)
    }
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WindowInfo {
    pub process: String,
    pub title: String,
}

unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let out = &mut *(lparam as *mut Vec<WindowInfo>);
    if IsWindowVisible(hwnd) == 0 {
        return 1;
    }
    let len = GetWindowTextLengthW(hwnd);
    if len <= 0 {
        return 1;
    }
    let mut buf = vec![0u16; len as usize + 1];
    let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
    if n <= 0 {
        return 1;
    }
    let title = String::from_utf16_lossy(&buf[..n as usize]);
    if let Some((pid, process)) = process_name(hwnd) {
        if pid != std::process::id() && !out.iter().any(|w| w.process.eq_ignore_ascii_case(&process)) {
            out.push(WindowInfo { process, title });
        }
    }
    1
}

/// Visible top-level windows, one entry per process.
pub fn list_windows() -> Vec<WindowInfo> {
    let mut out: Vec<WindowInfo> = Vec::new();
    unsafe {
        EnumWindows(Some(enum_proc), &mut out as *mut Vec<WindowInfo> as LPARAM);
    }
    out.sort_by(|a, b| a.process.to_lowercase().cmp(&b.process.to_lowercase()));
    out
}

pub fn clipboard_text() -> Option<String> {
    unsafe {
        if OpenClipboard(null_mut()) == 0 {
            return None;
        }
        let mut out = None;
        let h = GetClipboardData(CF_UNICODETEXT);
        if !h.is_null() {
            let p = GlobalLock(h as _) as *const u16;
            if !p.is_null() {
                let mut len = 0usize;
                while *p.add(len) != 0 && len < 1_000_000 {
                    len += 1;
                }
                out = Some(String::from_utf16_lossy(std::slice::from_raw_parts(p, len)));
                GlobalUnlock(h as _);
            }
        }
        CloseClipboard();
        out
    }
}
