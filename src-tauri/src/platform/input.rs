//! Input synthesis through `SendInput`. Every event carries `TAG` in
//! `dwExtraInfo` so our own hooks can recognise (and ignore) it.

use crate::models::{InputKey, MouseButton, Point, MOD_ALT, MOD_CTRL, MOD_SHIFT, MOD_WIN};
use std::mem::size_of;
use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
    KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, KEYEVENTF_UNICODE, MAPVK_VK_TO_VSC, MOUSEEVENTF_HWHEEL, MOUSEEVENTF_LEFTDOWN,
    MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
    MOUSEEVENTF_WHEEL, MOUSEEVENTF_XDOWN, MOUSEEVENTF_XUP, MOUSEINPUT,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, SetCursorPos};

/// Marker placed in `dwExtraInfo` of every synthesized event ("PHTM").
pub const TAG: usize = 0x5048_544D;

pub const VK_SHIFT: u16 = 0x10;
pub const VK_CONTROL: u16 = 0x11;
pub const VK_MENU: u16 = 0x12;
pub const VK_LWIN: u16 = 0x5B;
pub const VK_RETURN: u16 = 0x0D;
pub const VK_TAB: u16 = 0x09;
/// Unassigned virtual key, used to stop Alt/Win from opening menus after a
/// swallowed hotkey.
pub const VK_MASK: u16 = 0xE8;

fn send(inputs: &[INPUT]) -> bool {
    if inputs.is_empty() {
        return true;
    }
    let sent = unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), size_of::<INPUT>() as i32) };
    sent as usize == inputs.len()
}

fn mouse(flags: u32, data: i32) -> INPUT {
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx: 0,
                dy: 0,
                mouseData: data as _,
                dwFlags: flags as _,
                time: 0,
                dwExtraInfo: TAG,
            },
        },
    }
}

fn is_extended(vk: u16) -> bool {
    matches!(
        vk,
        0x21..=0x28 // PgUp, PgDn, End, Home, arrows
            | 0x2C // PrintScreen
            | 0x2D // Insert
            | 0x2E // Delete
            | 0x5B..=0x5D // Win keys, Apps
            | 0x6F // Numpad divide
            | 0x90 // NumLock
            | 0xA3 // Right Ctrl
            | 0xA5 // Right Alt
            | 0xA6..=0xB7 // Browser / media keys
    )
}

fn keyboard(vk: u16, up: bool) -> INPUT {
    let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
    let mut flags: u32 = if up { KEYEVENTF_KEYUP as u32 } else { 0 };
    if is_extended(vk) {
        flags |= KEYEVENTF_EXTENDEDKEY as u32;
    }
    // Scan codes are what games (DirectInput / raw input) read. Keys without
    // a scan code (media keys...) fall back to the virtual key.
    let media = (0xA6..=0xB7).contains(&vk);
    if scan != 0 && !media {
        flags |= KEYEVENTF_SCANCODE as u32;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk as _,
                wScan: scan,
                dwFlags: flags as _,
                time: 0,
                dwExtraInfo: TAG,
            },
        },
    }
}

fn unicode(unit: u16, up: bool) -> INPUT {
    let mut flags: u32 = KEYEVENTF_UNICODE as u32;
    if up {
        flags |= KEYEVENTF_KEYUP as u32;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: 0,
                wScan: unit,
                dwFlags: flags as _,
                time: 0,
                dwExtraInfo: TAG,
            },
        },
    }
}

fn button_flags(b: MouseButton) -> (u32, u32, i32) {
    match b {
        MouseButton::Left => (MOUSEEVENTF_LEFTDOWN as u32, MOUSEEVENTF_LEFTUP as u32, 0),
        MouseButton::Right => (MOUSEEVENTF_RIGHTDOWN as u32, MOUSEEVENTF_RIGHTUP as u32, 0),
        MouseButton::Middle => (MOUSEEVENTF_MIDDLEDOWN as u32, MOUSEEVENTF_MIDDLEUP as u32, 0),
        MouseButton::X1 => (MOUSEEVENTF_XDOWN as u32, MOUSEEVENTF_XUP as u32, 1),
        MouseButton::X2 => (MOUSEEVENTF_XDOWN as u32, MOUSEEVENTF_XUP as u32, 2),
    }
}

pub fn mouse_button(b: MouseButton, down: bool) -> bool {
    let (d, u, data) = button_flags(b);
    send(&[mouse(if down { d } else { u }, data)])
}

/// Single click (down + up in one SendInput call so nothing can interleave).
pub fn click(b: MouseButton) -> bool {
    let (d, u, data) = button_flags(b);
    send(&[mouse(d, data), mouse(u, data)])
}

pub fn double_click(b: MouseButton) -> bool {
    let (d, u, data) = button_flags(b);
    send(&[mouse(d, data), mouse(u, data), mouse(d, data), mouse(u, data)])
}

pub fn scroll(amount: i32, horizontal: bool) -> bool {
    let flags = (if horizontal {
        MOUSEEVENTF_HWHEEL
    } else {
        MOUSEEVENTF_WHEEL
    }) as u32;
    send(&[mouse(flags, amount.saturating_mul(120))])
}

pub fn key(vk: u16, down: bool) -> bool {
    send(&[keyboard(vk, !down)])
}

pub fn key_tap(vk: u16) -> bool {
    send(&[keyboard(vk, false), keyboard(vk, true)])
}

/// Presses or releases any key / mouse button.
pub fn press(k: InputKey, down: bool) -> bool {
    match k {
        InputKey::Key { vk } => key(vk, down),
        InputKey::Mouse { button } => mouse_button(button, down),
    }
}

pub fn mods_keys(mods: u8) -> Vec<u16> {
    let mut v = vec![];
    if mods & MOD_CTRL != 0 {
        v.push(VK_CONTROL);
    }
    if mods & MOD_ALT != 0 {
        v.push(VK_MENU);
    }
    if mods & MOD_SHIFT != 0 {
        v.push(VK_SHIFT);
    }
    if mods & MOD_WIN != 0 {
        v.push(VK_LWIN);
    }
    v
}

pub fn set_mods(mods: u8, down: bool) {
    let keys = mods_keys(mods);
    let inputs: Vec<INPUT> = if down {
        keys.iter().map(|k| keyboard(*k, false)).collect()
    } else {
        keys.iter().rev().map(|k| keyboard(*k, true)).collect()
    };
    send(&inputs);
}

/// Types text using Unicode keyboard events (layout independent).
pub fn type_char(c: char) -> bool {
    match c {
        '\n' => key_tap(VK_RETURN),
        '\t' => key_tap(VK_TAB),
        '\r' => true,
        _ => {
            let mut buf = [0u16; 2];
            let units = c.encode_utf16(&mut buf);
            let mut inputs = Vec::with_capacity(units.len() * 2);
            for u in units.iter() {
                inputs.push(unicode(*u, false));
            }
            for u in units.iter() {
                inputs.push(unicode(*u, true));
            }
            send(&inputs)
        }
    }
}

pub fn cursor_pos() -> Point {
    let mut p = POINT { x: 0, y: 0 };
    unsafe {
        GetCursorPos(&mut p);
    }
    Point { x: p.x, y: p.y }
}

pub fn set_cursor(x: i32, y: i32) {
    unsafe {
        SetCursorPos(x, y);
    }
}

/// Safety net used by the emergency stop: releases buttons and modifiers
/// that an interrupted automation may have left pressed.
pub fn release_everything() {
    let mut inputs = vec![];
    for b in [MouseButton::Left, MouseButton::Right, MouseButton::Middle] {
        let (_, u, data) = button_flags(b);
        inputs.push(mouse(u, data));
    }
    for vk in [0xA0u16, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C] {
        inputs.push(keyboard(vk, true));
    }
    send(&inputs);
}
