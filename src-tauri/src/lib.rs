//! Nebula for Mac: the native side.
//!
//! - The sheet connection (web app address + key) lives in the macOS Keychain
//!   and never reaches the page.
//! - Calls to the sheet's Nebula script are made here, so the page only ever
//!   sees the JSON answer.
//! - Closing the window hides it; Nebula stays in the menu bar so refresh-time
//!   notifications keep arriving. Cmd+Shift+N shows or hides it from anywhere.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const KEYCHAIN_SERVICE: &str = "com.ironsagent.nebula";
const KEYCHAIN_USER: &str = "sheet-connection";
const ACTIONS: [&str; 4] = ["briefs", "sync-get", "sync-put", "videos"];
const MAX_ANSWER: usize = 8 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
struct Connection {
    url: String,
    key: String,
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_USER).map_err(|e| e.to_string())
}

fn read_connection() -> Option<Connection> {
    let text = entry().ok()?.get_password().ok()?;
    serde_json::from_str(&text).ok()
}

/// Only an Apps Script web app address: https://script.google.com/macros/s/<id>/exec
fn url_ok(url: &str) -> bool {
    url.strip_prefix("https://script.google.com/macros/s/")
        .and_then(|rest| rest.strip_suffix("/exec"))
        .is_some_and(|id| {
            (20..=120).contains(&id.len())
                && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
        })
}

fn key_ok(key: &str) -> bool {
    (20..=200).contains(&key.len()) && key.chars().all(|c| c.is_ascii_alphanumeric())
}

#[tauri::command]
fn has_connection() -> bool {
    read_connection().is_some()
}

#[tauri::command]
fn set_connection(url: String, key: String) -> Result<(), String> {
    let (url, key) = (url.trim().to_string(), key.trim().to_string());
    if !url_ok(&url) {
        return Err("bad_url".into());
    }
    if !key_ok(&key) {
        return Err("that doesn't look like the script's key".into());
    }
    let text = serde_json::to_string(&Connection { url, key }).map_err(|e| e.to_string())?;
    entry()?.set_password(&text).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_connection() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// One call to the sheet's Nebula script. Returns its JSON answer as text.
/// Errors are short words the page can show: "not_connected", "offline", or an HTTP status.
#[tauri::command]
async fn nebula_call(action: String, payload: serde_json::Value) -> Result<String, String> {
    if !ACTIONS.contains(&action.as_str()) {
        return Err("unknown action".into());
    }
    let con = read_connection().ok_or("not_connected")?;
    let mut body = match payload {
        serde_json::Value::Object(m) => m,
        serde_json::Value::Null => serde_json::Map::new(),
        _ => return Err("bad payload".into()),
    };
    body.insert("key".into(), con.key.into());
    body.insert("action".into(), action.into());
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .user_agent("nebula-desktop")
        .build()
        .map_err(|e| e.to_string())?;
    // Apps Script answers a POST with a redirect to the result; reqwest follows it.
    let res = client
        .post(&con.url)
        .header("Content-Type", "application/json")
        .body(serde_json::Value::Object(body).to_string())
        .send()
        .await
        .map_err(|_| "offline".to_string())?;
    let status = res.status().as_u16();
    if status != 200 {
        return Err(format!("HTTP {status}"));
    }
    let bytes = res.bytes().await.map_err(|_| "offline".to_string())?;
    if bytes.len() > MAX_ANSWER {
        return Err("answer too big".into());
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !text.trim_start().starts_with('{') {
        // A login or error page instead of JSON: the deployment isn't open to the app.
        return Err("denied".into());
    }
    Ok(text)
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
            has_connection,
            set_connection,
            clear_connection,
            nebula_call,
            save_export
        ])
        .setup(move |app| {
            let show = MenuItem::with_id(app, "show", "Show Nebula", true, Some("CmdOrCtrl+Shift+N"))?;
            let refresh = MenuItem::with_id(app, "refresh", "Sync now", true, None::<&str>)?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_apps_script_addresses() {
        assert!(url_ok("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij_KLMNOP-qrs/exec"));
        assert!(!url_ok("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/dev"));
        assert!(!url_ok("http://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec"));
        assert!(!url_ok("https://evil.example/macros/s/AKfycbx1234567890abcdefghij/exec"));
        assert!(!url_ok("https://script.google.com/macros/s/a/b/exec"));
    }

    #[test]
    fn keys_are_plain() {
        assert!(key_ok(&"a1".repeat(32)));
        assert!(!key_ok("short"));
        assert!(!key_ok(&format!("{} x", "a".repeat(30))));
    }
}
