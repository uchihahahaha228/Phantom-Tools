use crate::engine::Ctx;
use crate::models::Template;
use crate::platform::{input, screen};
use chrono::Local;

/// Expands template variables: {date} {time} {datetime} {clipboard} {n}
pub fn expand(text: &str, iteration: u32) -> String {
    let now = Local::now();
    let mut out = text
        .replace("{date}", &now.format("%d/%m/%Y").to_string())
        .replace("{time}", &now.format("%H:%M").to_string())
        .replace("{datetime}", &now.format("%d/%m/%Y %H:%M").to_string())
        .replace("{n}", &iteration.to_string());
    if out.contains("{clipboard}") {
        let clip = screen::clipboard_text().unwrap_or_default();
        out = out.replace("{clipboard}", &clip);
    }
    out
}

pub fn run(ctx: &Ctx, t: &Template) -> Result<(), String> {
    if !ctx.wait_ms(t.start_delay_ms as u64) {
        return Ok(());
    }
    ctx.wait_modifiers_released();
    let repeat = t.repeat.max(1);
    for i in 0..repeat {
        let text = expand(&t.text, i + 1);
        for c in text.chars() {
            if ctx.cancelled() {
                return Ok(());
            }
            if !input::type_char(c) {
                return Err("input_blocked".into());
            }
            ctx.add(1);
            if t.char_delay_ms > 0 && !ctx.wait_ms(t.char_delay_ms as u64) {
                return Ok(());
            }
        }
        if t.press_enter {
            input::key_tap(input::VK_RETURN);
        }
        if i + 1 < repeat && !ctx.wait_ms(t.repeat_delay_ms as u64) {
            return Ok(());
        }
    }
    Ok(())
}
