use crate::engine::Ctx;
use crate::models::{ClickType, MultiClickerConfig};
use crate::platform::input;

/// Clicks every point in order, `loops` times (0 = until stopped).
pub fn run(ctx: &Ctx, cfg: &MultiClickerConfig) -> Result<(), String> {
    let original = input::cursor_pos();
    let mut iteration: u32 = 0;
    'outer: loop {
        for p in &cfg.points {
            if ctx.cancelled() {
                break 'outer;
            }
            input::set_cursor(p.x, p.y);
            let ok = match p.click_type {
                ClickType::Single => input::click(p.button),
                ClickType::Double => input::double_click(p.button),
            };
            if !ok {
                return Err("input_blocked".into());
            }
            ctx.add(1);
            if !ctx.wait_ms(p.delay_ms as u64) {
                break 'outer;
            }
        }
        iteration += 1;
        if cfg.loops != 0 && iteration >= cfg.loops {
            break;
        }
        if !ctx.wait_ms(cfg.loop_delay_ms as u64) {
            break;
        }
    }
    if cfg.restore_cursor {
        input::set_cursor(original.x, original.y);
    }
    Ok(())
}
