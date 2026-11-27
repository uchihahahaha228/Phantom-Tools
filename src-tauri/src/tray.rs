//! System tray icon and menu.

use crate::engine::Core;
use crate::i18n::tr;
use crate::models::{TaskTarget, Trigger};
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

fn build_menu(app: &AppHandle, lang: &str) -> tauri::Result<Menu<Wry>> {
    let open = MenuItem::with_id(app, "open", tr(lang, "tray_open"), true, None::<&str>)?;
    let autoclicker = MenuItem::with_id(app, "autoclicker", tr(lang, "tray_autoclicker"), true, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", tr(lang, "tray_quick"), true, None::<&str>)?;
    let stop = MenuItem::with_id(app, "stop", tr(lang, "tray_stop_all"), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", tr(lang, "tray_quit"), true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    Menu::with_items(app, &[&open, &sep1, &autoclicker, &quick, &stop, &sep2, &quit])
}

pub fn create(app: &AppHandle, core: &Arc<Core>) -> tauri::Result<()> {
    let menu = build_menu(app, &core.lang())?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Phantom")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let core = app.state::<Arc<Core>>().inner().clone();
            match event.id().as_ref() {
                "open" => core.show_main(),
                "autoclicker" => {
                    if let Err(e) = core.toggle(TaskTarget::AutoClicker, Trigger::Tray) {
                        core.notify("error", tr(&core.lang(), &e.to_string()));
                    }
                }
                "quick" => {
                    let v = !core.quick_panel_visible();
                    core.set_quick_panel(v);
                }
                "stop" => core.emergency(),
                "quit" => {
                    core.emergency();
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let core = tray.app_handle().state::<Arc<Core>>().inner().clone();
                core.show_main();
            }
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    Ok(())
}

pub fn refresh_language(app: &AppHandle, lang: &str) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("main"), build_menu(app, lang)) {
        let _ = tray.set_menu(Some(menu));
    }
}
