mod commands;
mod dispatcher;
mod engine;
mod error;
mod hotkeys;
mod i18n;
mod models;
mod modules;
mod platform;
mod store;
mod tray;

use crate::engine::Core;
use std::sync::atomic::Ordering::SeqCst;
use std::sync::{mpsc, Arc};
use tauri::{Manager, WindowEvent};

pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch just focuses the running instance.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(core) = app.try_state::<Arc<Core>>() {
                core.show_main();
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let store = store::Store::new(dir);
            let data = store.load_data();
            let history = store.load_history();
            let launched_by_autostart = std::env::args().any(|a| a == "--minimized");
            let start_hidden = launched_by_autostart && data.settings.start_minimized;
            let quick_panel = data.settings.quick_panel;

            let core = Arc::new(Core::new(app.handle().clone(), store, data, history));
            core.start_hidden.store(start_hidden, SeqCst);
            app.manage(core.clone());

            let (tx, rx) = mpsc::channel();
            platform::hook::start(tx);
            core.apply_bindings();
            dispatcher::start(core.clone(), rx);
            modules::scheduler::start(core.clone());
            modules::pixel::start(core.clone());
            modules::profiles::start_autoswitch(core.clone());
            core.start_ticker();
            tray::create(app.handle(), &core)?;

            // Safety net: if the interface fails to report ready, still show
            // the window so the app is never invisible without a reason.
            {
                let core = core.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    if !core.ui_ready.load(SeqCst) && !core.start_hidden.load(SeqCst) {
                        core.show_main();
                    }
                });
            }
            if quick_panel {
                core.set_quick_panel(true);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let Some(core) = app.try_state::<Arc<Core>>() else {
                    return;
                };
                if window.label() == "quick" {
                    api.prevent_close();
                    let _ = core.mutate("", |d| {
                        d.settings.quick_panel = false;
                        Ok(())
                    });
                    core.set_quick_panel(false);
                    return;
                }
                let to_tray = platform::lock(&core.data).settings.minimize_to_tray;
                if to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    core.emergency();
                    app.exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_ready,
            commands::get_bootstrap,
            commands::get_state,
            commands::update_settings,
            commands::set_hotkey,
            commands::start_capture,
            commands::cancel_capture,
            commands::save_profile,
            commands::create_profile,
            commands::delete_profile,
            commands::set_active_profile,
            commands::set_default_profile,
            commands::export_profile,
            commands::import_profile,
            commands::export_backup,
            commands::import_backup,
            commands::save_macro,
            commands::delete_macro,
            commands::duplicate_macro,
            commands::export_macros,
            commands::import_macros,
            commands::start_recording,
            commands::stop_recording,
            commands::toggle_global_recording,
            commands::save_template,
            commands::delete_template,
            commands::duplicate_template,
            commands::save_schedule,
            commands::delete_schedule,
            commands::save_watcher,
            commands::delete_watcher,
            commands::get_pixel_status,
            commands::read_pixel,
            commands::toggle_task,
            commands::start_task,
            commands::stop_task,
            commands::stop_all,
            commands::get_tasks,
            commands::get_history,
            commands::clear_history,
            commands::save_cps_result,
            commands::clear_cps_results,
            commands::get_cursor_pos,
            commands::list_windows,
            commands::set_self_guard,
            commands::set_quick_panel,
            commands::show_main_window,
            commands::open_data_dir,
            commands::quit_app,
            commands::hide_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Phantom");
}
