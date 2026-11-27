//! Data model shared with the frontend (serialized as camelCase JSON).

use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn new_id() -> String {
    format!("{:x}{:04x}", now_ms(), fastrand::u16(..))
}

// ---------------------------------------------------------------------------
// Input primitives
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    X1,
    X2,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum InputKey {
    Key { vk: u16 },
    Mouse { button: MouseButton },
}

pub const MOD_CTRL: u8 = 1;
pub const MOD_ALT: u8 = 2;
pub const MOD_SHIFT: u8 = 4;
pub const MOD_WIN: u8 = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Hotkey {
    pub mods: u8,
    pub key: InputKey,
}

impl Hotkey {
    pub const fn key(mods: u8, vk: u16) -> Self {
        Hotkey {
            mods,
            key: InputKey::Key { vk },
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ClickType {
    #[default]
    Single,
    Double,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Activation {
    #[default]
    Toggle,
    Hold,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum StopMode {
    #[default]
    Infinite,
    Count,
    Duration,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum TimingMode {
    #[default]
    Cps,
    Interval,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum LocationMode {
    #[default]
    Cursor,
    Fixed,
}

// ---------------------------------------------------------------------------
// Module configurations (stored per profile)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AutoClickerConfig {
    pub button: MouseButton,
    pub click_type: ClickType,
    pub timing: TimingMode,
    pub cps: f64,
    pub interval_ms: u64,
    pub jitter_pct: u8,
    pub hold_ms: u32,
    pub location: LocationMode,
    pub points: Vec<Point>,
    pub stop: StopMode,
    pub stop_count: u64,
    pub stop_secs: u64,
    pub activation: Activation,
    pub hotkey: Option<Hotkey>,
}

impl Default for AutoClickerConfig {
    fn default() -> Self {
        Self {
            button: MouseButton::Left,
            click_type: ClickType::Single,
            timing: TimingMode::Cps,
            cps: 12.0,
            interval_ms: 100,
            jitter_pct: 0,
            hold_ms: 0,
            location: LocationMode::Cursor,
            points: vec![],
            stop: StopMode::Infinite,
            stop_count: 100,
            stop_secs: 60,
            activation: Activation::Toggle,
            hotkey: Some(Hotkey::key(0, 0x75)), // F6
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ClickPoint {
    pub id: String,
    pub x: i32,
    pub y: i32,
    pub button: MouseButton,
    pub click_type: ClickType,
    pub delay_ms: u32,
}

impl Default for ClickPoint {
    fn default() -> Self {
        Self {
            id: new_id(),
            x: 0,
            y: 0,
            button: MouseButton::Left,
            click_type: ClickType::Single,
            delay_ms: 250,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MultiClickerConfig {
    pub points: Vec<ClickPoint>,
    pub loops: u32,
    pub loop_delay_ms: u32,
    pub restore_cursor: bool,
    pub hotkey: Option<Hotkey>,
}

impl Default for MultiClickerConfig {
    fn default() -> Self {
        Self {
            points: vec![],
            loops: 1,
            loop_delay_ms: 500,
            restore_cursor: true,
            hotkey: Some(Hotkey::key(0, 0x76)), // F7
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KeyPresserConfig {
    pub key: Option<InputKey>,
    pub mods: u8,
    pub interval_ms: u64,
    pub hold_ms: u32,
    pub jitter_pct: u8,
    pub stop: StopMode,
    pub stop_count: u64,
    pub stop_secs: u64,
    pub activation: Activation,
    pub hotkey: Option<Hotkey>,
}

impl Default for KeyPresserConfig {
    fn default() -> Self {
        Self {
            key: Some(InputKey::Key { vk: 0x45 }), // E
            mods: 0,
            interval_ms: 500,
            hold_ms: 30,
            jitter_pct: 0,
            stop: StopMode::Infinite,
            stop_count: 50,
            stop_secs: 60,
            activation: Activation::Toggle,
            hotkey: Some(Hotkey::key(0, 0x77)), // F8
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Remap {
    pub id: String,
    pub from: Option<InputKey>,
    pub to: Option<InputKey>,
    pub enabled: bool,
}

impl Default for Remap {
    fn default() -> Self {
        Self {
            id: new_id(),
            from: None,
            to: None,
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct RemapConfig {
    pub enabled: bool,
    pub mappings: Vec<Remap>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub process: Option<String>,
    pub autoclicker: AutoClickerConfig,
    pub multiclicker: MultiClickerConfig,
    pub keypresser: KeyPresserConfig,
    pub remap: RemapConfig,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Default for Profile {
    fn default() -> Self {
        let now = now_ms();
        Self {
            id: new_id(),
            name: "Default".into(),
            process: None,
            autoclicker: Default::default(),
            multiclicker: Default::default(),
            keypresser: Default::default(),
            remap: Default::default(),
            created_at: now,
            updated_at: now,
        }
    }
}

// ---------------------------------------------------------------------------
// Macros
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum MacroAction {
    KeyTap {
        key: InputKey,
        mods: u8,
        hold_ms: u32,
    },
    KeyDown {
        key: InputKey,
    },
    KeyUp {
        key: InputKey,
    },
    Click {
        button: MouseButton,
        pos: Option<Point>,
        double: bool,
    },
    MouseDown {
        button: MouseButton,
        pos: Option<Point>,
    },
    MouseUp {
        button: MouseButton,
        pos: Option<Point>,
    },
    Move {
        x: i32,
        y: i32,
    },
    Scroll {
        amount: i32,
        horizontal: bool,
    },
    Delay {
        ms: u32,
    },
    Text {
        text: String,
    },
}

fn yes() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroStep {
    pub id: String,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(flatten)]
    pub action: MacroAction,
}

impl MacroStep {
    pub fn new(action: MacroAction) -> Self {
        Self {
            id: new_id(),
            enabled: true,
            action,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Macro {
    pub id: String,
    pub name: String,
    pub category: String,
    pub favorite: bool,
    pub steps: Vec<MacroStep>,
    pub loops: u32,
    pub loop_delay_ms: u32,
    pub speed: f32,
    pub hotkey: Option<Hotkey>,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_run: Option<i64>,
    pub run_count: u32,
}

impl Default for Macro {
    fn default() -> Self {
        let now = now_ms();
        Self {
            id: new_id(),
            name: String::new(),
            category: String::new(),
            favorite: false,
            steps: vec![],
            loops: 1,
            loop_delay_ms: 0,
            speed: 1.0,
            hotkey: None,
            created_at: now,
            updated_at: now,
            last_run: None,
            run_count: 0,
        }
    }
}

// ---------------------------------------------------------------------------
// Auto typer templates
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Template {
    pub id: String,
    pub name: String,
    pub category: String,
    pub text: String,
    pub hotkey: Option<Hotkey>,
    pub char_delay_ms: u32,
    pub start_delay_ms: u32,
    pub press_enter: bool,
    pub repeat: u32,
    pub repeat_delay_ms: u32,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Default for Template {
    fn default() -> Self {
        let now = now_ms();
        Self {
            id: new_id(),
            name: String::new(),
            category: String::new(),
            text: String::new(),
            hotkey: None,
            char_delay_ms: 15,
            start_delay_ms: 0,
            press_enter: false,
            repeat: 1,
            repeat_delay_ms: 1000,
            created_at: now,
            updated_at: now,
        }
    }
}

// ---------------------------------------------------------------------------
// Tasks, scheduler, pixel detection
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TaskTarget {
    AutoClicker,
    MultiClicker,
    KeyPresser,
    Macro { id: String },
    Template { id: String },
    Pixel { id: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TaskKind {
    AutoClicker,
    MultiClicker,
    KeyPresser,
    AutoTyper,
    Macro,
    Pixel,
}

impl TaskTarget {
    pub fn kind(&self) -> TaskKind {
        match self {
            TaskTarget::AutoClicker => TaskKind::AutoClicker,
            TaskTarget::MultiClicker => TaskKind::MultiClicker,
            TaskTarget::KeyPresser => TaskKind::KeyPresser,
            TaskTarget::Macro { .. } => TaskKind::Macro,
            TaskTarget::Template { .. } => TaskKind::AutoTyper,
            TaskTarget::Pixel { .. } => TaskKind::Pixel,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Trigger {
    Manual,
    Hotkey,
    Schedule,
    Pixel,
    Quick,
    Tray,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInfo {
    pub id: u64,
    pub kind: TaskKind,
    pub target: TaskTarget,
    pub name: String,
    pub trigger: Trigger,
    pub started_at: i64,
    pub actions: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Completed,
    Stopped,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub kind: TaskKind,
    pub name: String,
    pub trigger: Trigger,
    pub started_at: i64,
    pub ended_at: i64,
    pub duration_ms: u64,
    pub actions: u64,
    pub outcome: Outcome,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ScheduleTrigger {
    Once { at: i64 },
    Daily { time: String, days: Vec<u8> },
    Interval { minutes: u32 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub target: TaskTarget,
    pub trigger: ScheduleTrigger,
    #[serde(default)]
    pub stop_after_secs: u32,
    #[serde(default)]
    pub last_run: Option<i64>,
    #[serde(default)]
    pub next_run: Option<i64>,
    #[serde(default)]
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum PixelAction {
    RunMacro { id: String },
    TypeTemplate { id: String },
    Click { button: MouseButton },
    PressKey { key: InputKey, mods: u8 },
    Notify,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelWatcher {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub x: i32,
    pub y: i32,
    pub color: String,
    pub tolerance: u8,
    pub interval_ms: u32,
    pub action: PixelAction,
    pub rearm: bool,
    pub cooldown_ms: u32,
    #[serde(default)]
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelStatus {
    pub color: Option<String>,
    pub matched: bool,
    pub last_fired: Option<i64>,
    pub fired_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpsResult {
    pub id: String,
    pub at: i64,
    pub duration_s: u32,
    pub clicks: u32,
    pub avg: f64,
    pub max: f64,
    pub consistency: f64,
}

// ---------------------------------------------------------------------------
// Settings and root document
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub language: String,
    pub theme: String,
    pub accent: String,
    pub minimize_to_tray: bool,
    pub start_minimized: bool,
    pub minimize_on_run: bool,
    pub notifications: bool,
    pub emergency_hotkey: Option<Hotkey>,
    pub record_hotkey: Option<Hotkey>,
    pub quick_panel_hotkey: Option<Hotkey>,
    pub quick_panel: bool,
    pub auto_switch_profiles: bool,
    pub reduce_motion: bool,
    pub record_mouse_moves: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: "es".into(),
            theme: "dark".into(),
            accent: "#9d8cf2".into(),
            minimize_to_tray: true,
            start_minimized: true,
            minimize_on_run: true,
            notifications: true,
            // Ctrl + Alt + End
            emergency_hotkey: Some(Hotkey::key(MOD_CTRL | MOD_ALT, 0x23)),
            // F9
            record_hotkey: Some(Hotkey::key(0, 0x78)),
            quick_panel_hotkey: None,
            quick_panel: false,
            auto_switch_profiles: false,
            reduce_motion: false,
            record_mouse_moves: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppData {
    pub version: u32,
    pub settings: Settings,
    pub profiles: Vec<Profile>,
    pub active_profile: String,
    pub default_profile: String,
    pub macros: Vec<Macro>,
    pub templates: Vec<Template>,
    pub schedules: Vec<Schedule>,
    pub watchers: Vec<PixelWatcher>,
    pub cps_results: Vec<CpsResult>,
}

impl Default for AppData {
    fn default() -> Self {
        let profile = Profile::default();
        let id = profile.id.clone();
        Self {
            version: 1,
            settings: Settings::default(),
            profiles: vec![profile],
            active_profile: id.clone(),
            default_profile: id,
            macros: vec![],
            templates: vec![],
            schedules: vec![],
            watchers: vec![],
            cps_results: vec![],
        }
    }
}

impl AppData {
    /// Repairs references after loading or importing.
    pub fn normalize(&mut self) {
        if self.profiles.is_empty() {
            self.profiles.push(Profile::default());
        }
        if !self.profiles.iter().any(|p| p.id == self.default_profile) {
            self.default_profile = self.profiles[0].id.clone();
        }
        if !self.profiles.iter().any(|p| p.id == self.active_profile) {
            self.active_profile = self.default_profile.clone();
        }
        for m in &mut self.macros {
            if !(0.1..=10.0).contains(&m.speed) {
                m.speed = 1.0;
            }
        }
        if self.cps_results.len() > 50 {
            let cut = self.cps_results.len() - 50;
            self.cps_results.drain(0..cut);
        }
    }

    pub fn active(&self) -> &Profile {
        self.profiles
            .iter()
            .find(|p| p.id == self.active_profile)
            .unwrap_or(&self.profiles[0])
    }

    pub fn active_mut(&mut self) -> &mut Profile {
        let id = self.active_profile.clone();
        let idx = self.profiles.iter().position(|p| p.id == id).unwrap_or(0);
        &mut self.profiles[idx]
    }
}
