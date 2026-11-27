//! Global hotkey registry: who owns which shortcut, conflict detection and
//! the binding table handed to the input hook.

use crate::models::{AppData, Hotkey, InputKey};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum HotkeyOwner {
    EmergencyStop,
    RecordMacro,
    QuickPanel,
    AutoClicker,
    MultiClicker,
    KeyPresser,
    Macro { id: String },
    Template { id: String },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Binding {
    pub owner: HotkeyOwner,
    /// Display name of the owner (macro / template name), empty for modules.
    pub name: String,
    pub hotkey: Hotkey,
}

/// All bindings that are currently live: global ones plus the active profile.
pub fn bindings(data: &AppData) -> Vec<Binding> {
    let mut v = Vec::new();
    let s = &data.settings;
    let mut push = |owner: HotkeyOwner, name: &str, hk: &Option<Hotkey>| {
        if let Some(h) = hk {
            v.push(Binding {
                owner,
                name: name.to_string(),
                hotkey: *h,
            });
        }
    };
    push(HotkeyOwner::EmergencyStop, "", &s.emergency_hotkey);
    push(HotkeyOwner::RecordMacro, "", &s.record_hotkey);
    push(HotkeyOwner::QuickPanel, "", &s.quick_panel_hotkey);
    let p = data.active();
    push(HotkeyOwner::AutoClicker, "", &p.autoclicker.hotkey);
    push(HotkeyOwner::MultiClicker, "", &p.multiclicker.hotkey);
    push(HotkeyOwner::KeyPresser, "", &p.keypresser.hotkey);
    for m in &data.macros {
        push(HotkeyOwner::Macro { id: m.id.clone() }, &m.name, &m.hotkey);
    }
    for t in &data.templates {
        push(HotkeyOwner::Template { id: t.id.clone() }, &t.name, &t.hotkey);
    }
    v
}

/// Table for the hook. On duplicates the first binding wins (emergency stop
/// first, so it can never be shadowed).
pub fn table(data: &AppData) -> HashMap<Hotkey, HotkeyOwner> {
    let mut map = HashMap::new();
    for b in bindings(data) {
        map.entry(b.hotkey).or_insert(b.owner);
    }
    map
}

/// Returns the binding that already uses `hk`, ignoring `owner` itself.
pub fn conflict(data: &AppData, hk: &Hotkey, owner: &HotkeyOwner) -> Option<Binding> {
    bindings(data)
        .into_iter()
        .find(|b| &b.hotkey == hk && &b.owner != owner)
}

/// Removes `hk` from whoever owns it (used when the user chooses "reassign").
pub fn release(data: &mut AppData, hk: &Hotkey) {
    let clear = |slot: &mut Option<Hotkey>| {
        if slot.as_ref() == Some(hk) {
            *slot = None;
        }
    };
    let s = &mut data.settings;
    clear(&mut s.emergency_hotkey);
    clear(&mut s.record_hotkey);
    clear(&mut s.quick_panel_hotkey);
    let p = data.active_mut();
    clear(&mut p.autoclicker.hotkey);
    clear(&mut p.multiclicker.hotkey);
    clear(&mut p.keypresser.hotkey);
    for m in &mut data.macros {
        clear(&mut m.hotkey);
    }
    for t in &mut data.templates {
        clear(&mut t.hotkey);
    }
}

/// Validates that a hotkey is usable as a global shortcut.
pub fn validate(hk: &Hotkey) -> Result<(), &'static str> {
    if let InputKey::Mouse { button } = hk.key {
        use crate::models::MouseButton::*;
        if matches!(button, Left | Right) {
            return Err("hotkey_mouse_primary");
        }
    }
    Ok(())
}
