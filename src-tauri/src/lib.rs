use rand::Rng;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent};
use tauri_plugin_shell::process::CommandChild;
use tauri_plugin_shell::ShellExt;
use tauri_plugin_updater::UpdaterExt;

const DEFAULT_DESKTOP_PORT: u16 = 38420;
const DEFAULT_MAX_SEATS: u8 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    pub port: u16,
    pub lan_enabled: bool,
    pub max_seats: u8,
    pub auto_check_updates: bool,
}

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            port: DEFAULT_DESKTOP_PORT,
            lan_enabled: false,
            max_seats: DEFAULT_MAX_SEATS,
            auto_check_updates: true,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub version: String,
    pub port: u16,
    pub lan_enabled: bool,
    pub max_seats: u8,
    pub auto_check_updates: bool,
    pub data_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResponse {
    pub available: bool,
    pub current_version: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressPayload {
    downloaded: u64,
    total: Option<u64>,
    percent: u8,
}

struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    config: Mutex<DesktopConfig>,
    data_dir: PathBuf,
}

fn load_or_create_config(data_dir: &Path) -> DesktopConfig {
    let config_path = data_dir.join("desktop-config.json");
    if let Ok(raw) = fs::read_to_string(&config_path) {
        if let Ok(parsed) = serde_json::from_str::<DesktopConfig>(&raw) {
            return parsed;
        }
    }
    let cfg = DesktopConfig::default();
    let _ = fs::create_dir_all(data_dir);
    if let Ok(serialized) = serde_json::to_string_pretty(&cfg) {
        let _ = fs::write(&config_path, serialized);
    }
    cfg
}

fn save_config(data_dir: &Path, cfg: &DesktopConfig) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let config_path = data_dir.join("desktop-config.json");
    let serialized = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(config_path, serialized).map_err(|e| e.to_string())
}

fn load_or_create_session_secret(data_dir: &Path) -> String {
    let secret_path = data_dir.join(".session_secret");
    if let Ok(existing) = fs::read_to_string(&secret_path) {
        let trimmed = existing.trim();
        if trimmed.len() >= 32 {
            return trimmed.to_string();
        }
    }
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    let _ = fs::create_dir_all(data_dir);
    let _ = fs::write(&secret_path, &hex);
    hex
}

fn wait_for_local_server(port: u16, timeout_secs: u64) -> bool {
    let addr = format!("127.0.0.1:{}", port);
    let attempts = timeout_secs * 4;
    for _ in 0..attempts {
        if let Ok(mut stream) = TcpStream::connect(&addr) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
            let req = format!(
                "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
                port
            );
            if stream.write_all(req.as_bytes()).is_ok() {
                let mut buf = [0u8; 256];
                if let Ok(n) = stream.read(&mut buf) {
                    let head = String::from_utf8_lossy(&buf[..n]);
                    if head.contains("200 OK") || head.contains("503") {
                        return true;
                    }
                }
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    false
}

#[tauri::command]
fn get_desktop_info(
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopRuntimeInfo, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?.clone();
    Ok(DesktopRuntimeInfo {
        version: app.package_info().version.to_string(),
        port: cfg.port,
        lan_enabled: cfg.lan_enabled,
        max_seats: cfg.max_seats,
        auto_check_updates: cfg.auto_check_updates,
        data_dir: state.data_dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn set_lan_sharing(
    enabled: bool,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
    cfg.lan_enabled = enabled;
    save_config(&state.data_dir, &cfg)?;
    Ok(cfg.clone())
}

#[tauri::command]
fn set_auto_check_updates(
    enabled: bool,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
    cfg.auto_check_updates = enabled;
    save_config(&state.data_dir, &cfg)?;
    Ok(cfg.clone())
}

#[tauri::command]
async fn check_for_update(app: AppHandle) -> Result<UpdateCheckResponse, String> {
    let current_version = app.package_info().version.to_string();
    let updater = app
        .updater()
        .map_err(|e| format!("Updater initialization failed: {}", e))?;

    match updater.check().await {
        Ok(Some(update)) => Ok(UpdateCheckResponse {
            available: true,
            current_version,
            version: Some(update.version.clone()),
            notes: update.body.clone(),
            pub_date: update.date.map(|d| d.to_string()),
        }),
        Ok(None) => Ok(UpdateCheckResponse {
            available: false,
            current_version,
            version: None,
            notes: None,
            pub_date: None,
        }),
        Err(e) => Err(format!("Failed to check for updates: {}", e)),
    }
}

#[tauri::command]
async fn download_and_install_update(app: AppHandle) -> Result<(), String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater initialization failed: {}", e))?;

    let update = updater
        .check()
        .await
        .map_err(|e| format!("Update lookup failed: {}", e))?
        .ok_or_else(|| "Application is already up to date.".to_string())?;

    let mut downloaded: u64 = 0;
    let progress_app = app.clone();

    update
        .download_and_install(
            move |chunk_length, content_length| {
                downloaded += chunk_length as u64;
                let percent = match content_length {
                    Some(total) if total > 0 => {
                        ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8
                    }
                    _ => 0,
                };
                let _ = progress_app.emit(
                    "desktop-update-progress",
                    UpdateProgressPayload {
                        downloaded,
                        total: content_length,
                        percent,
                    },
                );
            },
            || {},
        )
        .await
        .map_err(|e| format!("Update installation failed: {}", e))?;

    app.restart()
}

#[tauri::command]
fn restart_desktop_app(app: AppHandle) {
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));
    }

    let app = builder
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from(".brandyar-desktop-data"));
            let _ = fs::create_dir_all(&data_dir);
            let uploads_dir = data_dir.join("uploads");
            let _ = fs::create_dir_all(&uploads_dir);

            let cfg = load_or_create_config(&data_dir);
            let session_secret = load_or_create_session_secret(&data_dir);

            let mut spawned_child: Option<CommandChild> = None;

            #[cfg(not(debug_assertions))]
            {
                let bind_host = if cfg.lan_enabled {
                    "0.0.0.0"
                } else {
                    "127.0.0.1"
                };

                let resource_dir = app.path().resource_dir().unwrap_or_else(|_| data_dir.clone());
                let frontend_dir = resource_dir.join("frontend");
                let pglite_dir = resource_dir.join("pglite");

                let sidecar = app
                    .shell()
                    .sidecar("binaries/brandyar-server")
                    .expect("Failed to configure brandyar-server sidecar")
                    .env("NODE_ENV", "production")
                    .env("PORT", cfg.port.to_string())
                    .env("BRANDYAR_EDITION", "desktop")
                    .env("BRANDYAR_DB_DRIVER", "pglite")
                    .env("BRANDYAR_DATA_DIR", data_dir.to_string_lossy().to_string())
                    .env(
                        "BRANDYAR_FRONTEND_DIR",
                        frontend_dir.to_string_lossy().to_string(),
                    )
                    .env(
                        "BRANDYAR_PGLITE_DIR",
                        pglite_dir.to_string_lossy().to_string(),
                    )
                    .env("STORAGE_DRIVER", "local")
                    .env(
                        "STORAGE_LOCAL_DIR",
                        uploads_dir.to_string_lossy().to_string(),
                    )
                    .env("BRANDYAR_LAN_ENABLED", cfg.lan_enabled.to_string())
                    .env("BRANDYAR_BIND_HOST", bind_host)
                    .env("BRANDYAR_MAX_SEATS", cfg.max_seats.to_string())
                    .env("SESSION_SECRET", session_secret);

                let (_rx, child) = sidecar
                    .spawn()
                    .expect("Failed to start Brandyar local engine sidecar");
                spawned_child = Some(child);
            }

            #[cfg(debug_assertions)]
            {
                let _ = session_secret;
            }

            app.manage(SidecarState {
                child: Mutex::new(spawned_child),
                config: Mutex::new(cfg.clone()),
                data_dir,
            });

            let app_handle = app.handle().clone();
            let port = cfg.port;
            std::thread::spawn(move || {
                let _ready = wait_for_local_server(port, 25);
                if let Some(window) = app_handle.get_webview_window("main") {
                    #[cfg(not(debug_assertions))]
                    {
                        if let Ok(url) = format!("http://127.0.0.1:{}", port).parse() {
                            let _ = window.navigate(url);
                        }
                    }
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_info,
            set_lan_sharing,
            set_auto_check_updates,
            check_for_update,
            download_and_install_update,
            restart_desktop_app
        ])
        .build(tauri::generate_context!())
        .expect("Error while building Brandyar Desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<SidecarState>() {
                if let Ok(mut guard) = state.child.lock() {
                    if let Some(child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
    });
}
