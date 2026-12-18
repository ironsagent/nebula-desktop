//! Nebula for Mac: the native side.
//!
//! - The feed key lives in the macOS Keychain and never reaches the page.
//! - The feed is fetched here (GitHub contents API, read-only key), so the page
//!   only ever sees the JSON text.
//! - Closing the window hides it; Nebula stays in the menu bar so refresh-time
//!   notifications keep arriving. Cmd+Shift+N shows or hides it from anywhere.

use std::time::Duration;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Where the engine publishes the feed (nebula-engine, branch `feed`).
const FEED_REPO: &str = "ironsagent/nebula-engine";
const FEED_BRANCH: &str = "feed";
const FEED_FILES: [&str; 2] = ["today.json", "explore.json"];
const KEYCHAIN_SERVICE: &str = "com.ironsagent.nebula";
const KEYCHAIN_USER: &str = "feed-key";

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_USER).map_err(|e| e.to_string())
}

fn read_key() -> Option<String> {
    entry().ok()?.get_password().ok().filter(|k| !k.trim().is_empty())
}

#[tauri::command]
fn has_feed_key() -> bool {
    read_key().is_some()
}

#[tauri::command]
fn set_feed_key(key: String) -> Result<(), String> {
    let key = key.trim();
    let looks_right = key.len() >= 20
        && key.len() <= 300
        && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    if !looks_right {
        return Err("that doesn't look like a GitHub key".into());
    }
    entry()?.set_password(key).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_feed_key() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// One feed file as text. Errors are short words the page can show:
/// "no_key", "key_refused", "not_published", "offline", or an HTTP status.
#[tauri::command]
async fn fetch_feed(name: String) -> Result<String, String> {
    if !FEED_FILES.contains(&name.as_str()) {
        return Err("unknown feed file".into());
    }
    let key = read_key().ok_or("no_key")?;
    let url = format!(
        "https://api.github.com/repos/{FEED_REPO}/contents/feed/{name}?ref={FEED_BRANCH}"
    );
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("nebula-desktop")
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .get(url)
        .bearer_auth(key)
        .header("Accept", "application/vnd.github.raw+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|_| "offline".to_string())?;
    match res.status().as_u16() {
        200 => res.text().await.map_err(|_| "offline".to_string()),
        401 | 403 => Err("key_refused".into()),
        404 => Err("not_published".into()),
        s => Err(format!("HTTP {s}")),
    }
}

/// Saves an export to ~/Downloads (or the home folder) and returns the path.
/// `stamp` comes from the page (its local date and time) and may hold only
/// digits, dashes and dots, so it can't steer the file anywhere else.
#[tauri::command]
fn save_export(text: String, stamp: String) -> Result<String, String> {
    if stamp.is_empty() || stamp.len() > 20 || !stamp.chars().all(|c| c.is_ascii_digit() || c == '-' || c == '.') {
        return Err("bad file name".into());
    }
    let dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .ok_or("no Downloads folder")?;
    let path = dir.join(format!("Nebula backup {stamp}.json"));
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

fn toggle(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) {
            let _ = w.hide();
        } else {
            reveal(app);
        }
    }
}

fn reveal(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn run() {
    let hotkey = Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::KeyN);
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| reveal(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, sc, ev| {
                    if sc == &hotkey && ev.state() == ShortcutState::Pressed {
                        toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            has_feed_key,
            set_feed_key,
            clear_feed_key,
            fetch_feed,
            save_export
        ])
        .setup(move |app| {
            let show = MenuItem::with_id(app, "show", "Show Nebula", true, Some("CmdOrCtrl+Shift+N"))?;
            let refresh = MenuItem::with_id(app, "refresh", "Refresh briefs", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Nebula", true, Some("CmdOrCtrl+Q"))?;
            let menu = Menu::with_items(app, &[&show, &refresh, &quit])?;
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            TrayIconBuilder::with_id("nebula")
                .icon_templated(icon)
                .tooltip("Nebula")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => reveal(app),
                    "refresh" => {
                        reveal(app);
                        let _ = app.emit("nebula://refresh", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        toggle(tray.app_handle());
                    }
                })
                .build(app)?;
            // A taken shortcut (another app owns it) must not stop Nebula opening.
            let _ = app.global_shortcut().register(hotkey);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Keep running in the menu bar so notifications still arrive.
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Nebula")
        .run(|app, event| {
            // Clicking the Dock icon brings the window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                reveal(app);
            }
            let _ = (app, event);
        });
}
