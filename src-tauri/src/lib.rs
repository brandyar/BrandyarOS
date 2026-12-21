use rand::Rng;
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_updater::UpdaterExt;

const DEFAULT_DESKTOP_PORT: u16 = 38420;
const DEFAULT_MAX_SEATS: u16 = 3;
const DEFAULT_CLOUD_SERVER_URL: &str = "https://my.brandyar.com";

fn default_port() -> u16 {
    DEFAULT_DESKTOP_PORT
}

fn default_max_seats() -> u16 {
    DEFAULT_MAX_SEATS
}

fn default_true() -> bool {
    true
}

fn default_connection_mode() -> String {
    "offline".to_string()
}

fn default_cloud_server_url() -> String {
    DEFAULT_CLOUD_SERVER_URL.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub lan_enabled: bool,
    #[serde(default = "default_max_seats")]
    pub max_seats: u16,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_connection_mode")]
    pub connection_mode: String,
    #[serde(default = "default_cloud_server_url")]
    pub cloud_server_url: String,
    #[serde(default)]
    pub lan_host_url: String,
    #[serde(default = "default_true")]
    pub offline_opt_in: bool,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            port: DEFAULT_DESKTOP_PORT,
            lan_enabled: false,
            max_seats: DEFAULT_MAX_SEATS,
            auto_check_updates: true,
            connection_mode: default_connection_mode(),
            cloud_server_url: default_cloud_server_url(),
            lan_host_url: String::new(),
            offline_opt_in: true,
            extra: serde_json::Map::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub version: String,
    pub port: u16,
    pub lan_enabled: bool,
    pub max_seats: u16,
    pub auto_check_updates: bool,
    pub connection_mode: String,
    pub cloud_server_url: String,
    pub lan_host_url: String,
    pub offline_opt_in: bool,
    pub data_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanProbeResult {
    pub reachable: bool,
    pub normalized_url: String,
    pub message: String,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopBootStatus {
    pub port: u16,
    pub ready: bool,
    pub url: String,
    pub connection_mode: String,
    pub data_dir: String,
    pub log_tail: String,
}

struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    config: Mutex<DesktopConfig>,
    lan_host_unreachable: Mutex<bool>,
    data_dir: PathBuf,
}

fn validate_safe_cloud_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Cloud server URL is required.".to_string());
    }
    let lower = trimmed.to_lowercase();
    let allowed = lower.starts_with("https://")
        || lower.starts_with("http://localhost")
        || lower.starts_with("http://127.0.0.1");
    if !allowed {
        return Err("Cloud server URL must start with https:// (or http://localhost for local testing).".to_string());
    }
    if lower.contains('@') || lower.contains("169.254.") || lower.contains("metadata.google") {
        return Err("Cloud server URL is not permitted.".to_string());
    }
    Ok(trimmed.to_string())
}

fn validate_safe_lan_url(raw: &str) -> Result<String, String> {
    let mut trimmed = raw.trim().trim_end_matches('/').to_string();
    if trimmed.is_empty() {
        return Err("LAN host address is required (e.g. http://192.168.1.42:38420).".to_string());
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("LAN host address cannot contain spaces.".to_string());
    }
    if !trimmed.contains("://") {
        trimmed = format!("http://{}", trimmed);
    }
    let lower = trimmed.to_lowercase();
    let (scheme, rest) = if lower.starts_with("http://") {
        ("http", &trimmed[7..])
    } else if lower.starts_with("https://") {
        ("https", &trimmed[8..])
    } else {
        return Err("LAN host address must start with http:// or https://.".to_string());
    };
    if lower.contains('@') || lower.contains("169.254.") || lower.contains("metadata.google") {
        return Err("LAN host address is not permitted.".to_string());
    }
    let authority = rest.split('/').next().unwrap_or("").trim();
    if authority.is_empty() {
        return Err("LAN host address is missing a host or IP.".to_string());
    }
    // If user entered a bare IP/hostname without port over http, default to 38420
    let normalized_authority = if scheme == "http" && !authority.contains(':') {
        format!("{}:{}", authority, DEFAULT_DESKTOP_PORT)
    } else {
        authority.to_string()
    };
    Ok(format!("{}://{}", scheme, normalized_authority))
}

fn validate_safe_initial_path(raw: Option<String>) -> Result<String, String> {
    let Some(val) = raw else {
        return Ok(String::new());
    };
    let trimmed = val.trim();
    if trimmed.is_empty() || trimmed == "/" {
        return Ok(String::new());
    }
    if trimmed.len() > 512
        || !trimmed.starts_with('/')
        || trimmed.starts_with("//")
        || trimmed.contains("..")
        || trimmed.contains('\\')
        || trimmed.contains('@')
        || trimmed.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err("Invalid initial navigation path.".to_string());
    }
    Ok(trimmed.to_string())
}

fn extract_host_port(url: &str) -> Option<(String, u16)> {
    let lower = url.to_lowercase();
    let (default_port, rest) = if lower.starts_with("https://") {
        (443u16, &url[8..])
    } else if lower.starts_with("http://") {
        (80u16, &url[7..])
    } else {
        return None;
    };
    let authority = rest.split('/').next().unwrap_or("").trim();
    if authority.is_empty() {
        return None;
    }
    if let Some((host, port_str)) = authority.rsplit_once(':') {
        let port = port_str.parse::<u16>().ok()?;
        Some((host.to_string(), port))
    } else {
        Some((authority.to_string(), default_port))
    }
}

fn probe_http_health(url: &str, timeout_ms: u64) -> bool {
    let Some((host, port)) = extract_host_port(url) else {
        return false;
    };
    let addr_str = format!("{}:{}", host, port);
    let Ok(mut addrs) = addr_str.to_socket_addrs() else {
        return false;
    };
    let Some(sock_addr) = addrs.next() else {
        return false;
    };
    let timeout = Duration::from_millis(timeout_ms);
    if let Ok(mut stream) = TcpStream::connect_timeout(&sock_addr, timeout) {
        let _ = stream.set_read_timeout(Some(timeout));
        let _ = stream.set_write_timeout(Some(timeout));
        let req = format!(
            "GET /api/health HTTP/1.1\r\nHost: {}:{}\r\nConnection: close\r\n\r\n",
            host, port
        );
        if stream.write_all(req.as_bytes()).is_ok() {
            let mut buf = [0u8; 512];
            if let Ok(n) = stream.read(&mut buf) {
                let head = String::from_utf8_lossy(&buf[..n]);
                if head.contains("200 OK") || head.contains("503") {
                    return true;
                }
            }
        }
    }
    false
}

fn kill_orphan_sidecars() {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/T", "/IM", "brandyar-server.exe"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("pkill")
            .args(["-9", "-x", "brandyar-server"])
            .output();
    }
}

fn kill_sidecar_if_running(app: &AppHandle) {
    if let Some(state) = app.try_state::<SidecarState>() {
        if let Ok(mut guard) = state.child.lock() {
            if let Some(child) = guard.take() {
                let _ = child.kill();
            }
        }
    }
    kill_orphan_sidecars();
}

#[allow(dead_code)]
fn is_port_free(port: u16) -> bool {
    let loopback_ok = TcpListener::bind(("127.0.0.1", port)).map(drop).is_ok();
    if !loopback_ok {
        return false;
    }
    TcpListener::bind(("0.0.0.0", port)).map(drop).is_ok()
}

#[allow(dead_code)]
fn wait_for_port_release(port: u16, timeout_ms: u64) {
    let deadline = std::time::Instant::now() + Duration::from_millis(timeout_ms);
    while std::time::Instant::now() < deadline {
        if is_port_free(port) {
            return;
        }
        std::thread::sleep(Duration::from_millis(120));
    }
}

fn append_log(data_dir: &Path, line: &str) {
    let log_path = data_dir.join("brandyar-desktop.log");
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
        let _ = writeln!(file, "{}", line);
    }
}

fn load_or_create_config(data_dir: &Path) -> DesktopConfig {
    let config_path = data_dir.join("desktop-config.json");
    if let Ok(raw) = fs::read_to_string(&config_path) {
        match serde_json::from_str::<DesktopConfig>(&raw) {
            Ok(parsed) => return parsed,
            Err(err) => {
                append_log(
                    data_dir,
                    &format!("[config] deserialize warning (recovering fields): {}", err),
                );
                if let Ok(serde_json::Value::Object(mut obj)) =
                    serde_json::from_str::<serde_json::Value>(&raw)
                {
                    let mut recovered = DesktopConfig::default();
                    if let Some(p) = obj.remove("port").and_then(|v| v.as_u64()) {
                        if p > 0 && p <= u16::MAX as u64 {
                            recovered.port = p as u16;
                        }
                    }
                    if let Some(v) = obj.remove("lanEnabled").and_then(|v| v.as_bool()) {
                        recovered.lan_enabled = v;
                    }
                    if let Some(v) = obj.remove("maxSeats").and_then(|v| v.as_u64()) {
                        if v > 0 && v <= u16::MAX as u64 {
                            recovered.max_seats = v as u16;
                        }
                    }
                    if let Some(v) = obj.remove("autoCheckUpdates").and_then(|v| v.as_bool()) {
                        recovered.auto_check_updates = v;
                    }
                    if let Some(v) = obj.remove("connectionMode").and_then(|v| v.as_str().map(String::from)) {
                        let norm = v.trim().to_lowercase();
                        if norm == "offline" || norm == "online" || norm == "lan_client" {
                            recovered.connection_mode = norm;
                        }
                    }
                    if let Some(v) = obj.remove("cloudServerUrl").and_then(|v| v.as_str().map(String::from)) {
                        if !v.trim().is_empty() {
                            recovered.cloud_server_url = v;
                        }
                    }
                    if let Some(v) = obj.remove("lanHostUrl").and_then(|v| v.as_str().map(String::from)) {
                        recovered.lan_host_url = v;
                    }
                    if let Some(v) = obj.remove("offlineOptIn").and_then(|v| v.as_bool()) {
                        recovered.offline_opt_in = v;
                    }
                    recovered.extra = obj;
                    return recovered;
                }
                // Never overwrite an existing unreadable config file with offline defaults
                return DesktopConfig::default();
            }
        }
    }
    let cfg = DesktopConfig::default();
    let _ = fs::create_dir_all(data_dir);
    if !config_path.exists() {
        if let Ok(serialized) = serde_json::to_string_pretty(&cfg) {
            let _ = fs::write(&config_path, serialized);
        }
    }
    cfg
}

fn write_and_sync(path: &Path, content: &[u8]) -> std::io::Result<()> {
    let mut file = fs::File::create(path)?;
    file.write_all(content)?;
    file.sync_all()
}

fn save_config(data_dir: &Path, cfg: &DesktopConfig) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let config_path = data_dir.join("desktop-config.json");
    let serialized = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    let tmp_path = data_dir.join("desktop-config.json.tmp");
    if write_and_sync(&tmp_path, serialized.as_bytes()).is_ok() {
        if fs::rename(&tmp_path, &config_path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    }
    write_and_sync(&config_path, serialized.as_bytes()).map_err(|e| e.to_string())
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

fn probe_local_server_once(port: u16) -> bool {
    let addr = format!("127.0.0.1:{}", port);
    if let Ok(mut stream) = TcpStream::connect(&addr) {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(1200)));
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
    false
}

fn read_log_tail(data_dir: &Path, max_lines: usize) -> String {
    let log_path = data_dir.join("brandyar-desktop.log");
    match fs::read_to_string(log_path) {
        Ok(content) => {
            let lines: Vec<&str> = content.lines().collect();
            let start = lines.len().saturating_sub(max_lines);
            lines[start..].join("\n")
        }
        Err(_) => String::new(),
    }
}

fn wait_for_local_server(port: u16, timeout_secs: u64) -> bool {
    let attempts = timeout_secs * 4;
    for _ in 0..attempts {
        if probe_local_server_once(port) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    false
}

#[tauri::command]
fn get_desktop_boot_status(
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopBootStatus, String> {
    let cfg = load_or_create_config(&state.data_dir);
    let lan_unreachable = state
        .lan_host_unreachable
        .lock()
        .map(|g| *g)
        .unwrap_or(false);

    let (ready, url) = if cfg.connection_mode == "online" {
        let cloud_url = validate_safe_cloud_url(&cfg.cloud_server_url)
            .unwrap_or_else(|_| DEFAULT_CLOUD_SERVER_URL.to_string());
        (true, cloud_url)
    } else if cfg.connection_mode == "lan_client" {
        if !lan_unreachable {
            if let Ok(lan_url) = validate_safe_lan_url(&cfg.lan_host_url) {
                (true, lan_url)
            } else {
                (
                    probe_local_server_once(cfg.port),
                    format!("http://127.0.0.1:{}/?lanHostUnreachable=1", cfg.port),
                )
            }
        } else {
            (
                probe_local_server_once(cfg.port),
                format!("http://127.0.0.1:{}/?lanHostUnreachable=1", cfg.port),
            )
        }
    } else {
        (
            probe_local_server_once(cfg.port),
            format!("http://127.0.0.1:{}", cfg.port),
        )
    };

    Ok(DesktopBootStatus {
        port: cfg.port,
        ready,
        url,
        connection_mode: cfg.connection_mode,
        data_dir: state.data_dir.to_string_lossy().to_string(),
        log_tail: read_log_tail(&state.data_dir, 25),
    })
}

#[tauri::command]
fn get_desktop_info(
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopRuntimeInfo, String> {
    let fresh_cfg = load_or_create_config(&state.data_dir);
    if let Ok(mut guard) = state.config.lock() {
        *guard = fresh_cfg.clone();
    }
    Ok(DesktopRuntimeInfo {
        version: app.package_info().version.to_string(),
        port: fresh_cfg.port,
        lan_enabled: fresh_cfg.lan_enabled,
        max_seats: fresh_cfg.max_seats,
        auto_check_updates: fresh_cfg.auto_check_updates,
        connection_mode: fresh_cfg.connection_mode,
        cloud_server_url: fresh_cfg.cloud_server_url,
        lan_host_url: fresh_cfg.lan_host_url,
        offline_opt_in: fresh_cfg.offline_opt_in,
        data_dir: state.data_dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn probe_lan_host(lan_url: String) -> Result<LanProbeResult, String> {
    let normalized_url = validate_safe_lan_url(&lan_url)?;
    let reachable = probe_http_health(&normalized_url, 2500);
    let message = if reachable {
        format!("Connected to Brandyar LAN host at {}", normalized_url)
    } else {
        format!(
            "Could not reach Brandyar LAN host at {}. Make sure Brandyar Desktop is running on the host computer with LAN sharing enabled.",
            normalized_url
        )
    };
    Ok(LanProbeResult {
        reachable,
        normalized_url,
        message,
    })
}

#[tauri::command]
fn set_lan_sharing(
    enabled: bool,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    let mut cfg = load_or_create_config(&state.data_dir);
    cfg.lan_enabled = enabled;
    save_config(&state.data_dir, &cfg)?;
    *guard = cfg.clone();
    Ok(cfg)
}

#[tauri::command]
fn set_desktop_connection_mode(
    mode: String,
    cloud_url: Option<String>,
    lan_url: Option<String>,
    offline_opt_in: Option<bool>,
    initial_path: Option<String>,
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    let normalized_mode = mode.trim().to_lowercase();
    if normalized_mode != "offline"
        && normalized_mode != "online"
        && normalized_mode != "lan_client"
    {
        return Err("Connection mode must be 'offline', 'online', or 'lan_client'.".to_string());
    }

    let safe_path = validate_safe_initial_path(initial_path)?;

    let next_cfg = {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        let mut cfg = load_or_create_config(&state.data_dir);
        if let Some(raw_url) = cloud_url {
            if !raw_url.trim().is_empty() {
                cfg.cloud_server_url = validate_safe_cloud_url(&raw_url)?;
            }
        }
        if let Some(raw_lan) = lan_url {
            if !raw_lan.trim().is_empty() {
                cfg.lan_host_url = validate_safe_lan_url(&raw_lan)?;
            }
        }
        if normalized_mode == "lan_client" {
            cfg.lan_host_url = validate_safe_lan_url(&cfg.lan_host_url)?;
        }
        cfg.connection_mode = normalized_mode.clone();
        cfg.offline_opt_in = offline_opt_in.unwrap_or(normalized_mode != "online");
        save_config(&state.data_dir, &cfg)?;
        *guard = cfg.clone();
        append_log(
            &state.data_dir,
            &format!(
                "[mode] saved connection_mode={} lan_host={} cloud_url={}",
                cfg.connection_mode, cfg.lan_host_url, cfg.cloud_server_url
            ),
        );
        cfg
    };

    if let Ok(mut unreachable_guard) = state.lan_host_unreachable.lock() {
        *unreachable_guard = false;
    }

    if normalized_mode == "lan_client" {
        // Free local sidecar resources when operating as a pure LAN client
        kill_sidecar_if_running(&app);
        if let Some(window) = app.get_webview_window("main") {
            let target_url = format!("{}{}", validate_safe_lan_url(&next_cfg.lan_host_url)?, safe_path);
            if let Ok(parsed) = target_url.parse() {
                let _ = window.navigate(parsed);
            }
        }
        return Ok(next_cfg);
    }

    if normalized_mode == "offline" {
        if probe_local_server_once(next_cfg.port) {
            if let Some(window) = app.get_webview_window("main") {
                let target_url = format!("http://127.0.0.1:{}{}", next_cfg.port, safe_path);
                if let Ok(parsed) = target_url.parse() {
                    let _ = window.navigate(parsed);
                }
            }
        } else {
            // Ensure no orphaned sidecar holds the port before relaunching local server
            kill_sidecar_if_running(&app);
            wait_for_port_release(next_cfg.port, 3000);
            app.restart();
        }
        return Ok(next_cfg);
    }

    // Switching to online Cloud mode frees the local sidecar and port cleanly
    kill_sidecar_if_running(&app);
    if let Some(window) = app.get_webview_window("main") {
        let target_url = format!("{}{}", validate_safe_cloud_url(&next_cfg.cloud_server_url)?, safe_path);
        if let Ok(parsed) = target_url.parse() {
            let _ = window.navigate(parsed);
        }
    }

    Ok(next_cfg)
}

#[tauri::command]
fn stage_cloud_migration_and_switch_offline(
    bundle_json: String,
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    const MAX_BUNDLE_BYTES: usize = 25 * 1024 * 1024;
    if bundle_json.len() > MAX_BUNDLE_BYTES {
        return Err("Cloud migration bundle exceeds the 25 MB safety limit.".to_string());
    }
    // Validate JSON structure before staging to local data_dir
    let _: serde_json::Value =
        serde_json::from_str(&bundle_json).map_err(|_| "Invalid migration JSON payload.".to_string())?;

    fs::create_dir_all(&state.data_dir).map_err(|e| e.to_string())?;
    let target_file = state.data_dir.join("pending-cloud-migration.json");
    fs::write(&target_file, bundle_json.as_bytes()).map_err(|e| e.to_string())?;

    let next_cfg = {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        let mut cfg = load_or_create_config(&state.data_dir);
        cfg.connection_mode = "offline".to_string();
        cfg.offline_opt_in = true;
        save_config(&state.data_dir, &cfg)?;
        *guard = cfg.clone();
        cfg
    };

    if probe_local_server_once(next_cfg.port) {
        if let Some(window) = app.get_webview_window("main") {
            let local_url = format!("http://127.0.0.1:{}/?importCloudMigration=1", next_cfg.port);
            if let Ok(parsed) = local_url.parse() {
                let _ = window.navigate(parsed);
            }
        }
    } else {
        kill_sidecar_if_running(&app);
        wait_for_port_release(next_cfg.port, 3000);
        app.restart();
    }

    Ok(next_cfg)
}

#[tauri::command]
fn set_auto_check_updates(
    enabled: bool,
    state: tauri::State<'_, SidecarState>,
) -> Result<DesktopConfig, String> {
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    let mut cfg = load_or_create_config(&state.data_dir);
    cfg.auto_check_updates = enabled;
    save_config(&state.data_dir, &cfg)?;
    *guard = cfg.clone();
    Ok(cfg)
}

async fn check_update_with_fallback(
    app: &AppHandle,
    timeout: Duration,
    data_dir: &Path,
) -> Result<Option<tauri_plugin_updater::Update>, String> {
    let primary_updater = app
        .updater_builder()
        .timeout(timeout)
        .build()
        .map_err(|e| format!("Updater initialization failed: {}", e))?;

    match primary_updater.check().await {
        Ok(update) => {
            if let Some(ref u) = update {
                append_log(
                    data_dir,
                    &format!("[updater] update available: v{}", u.version),
                );
            }
            Ok(update)
        }
        Err(first_err) => {
            let first_msg = first_err.to_string();
            append_log(
                data_dir,
                &format!(
                    "[updater] primary check failed ({}); retrying without system proxy",
                    first_msg
                ),
            );

            let direct_updater = match app.updater_builder().no_proxy().timeout(timeout).build() {
                Ok(u) => u,
                Err(_) => return Err(format!("Failed to check for updates: {}", first_msg)),
            };

            match direct_updater.check().await {
                Ok(update) => {
                    append_log(
                        data_dir,
                        "[updater] direct no-proxy check succeeded",
                    );
                    Ok(update)
                }
                Err(second_err) => {
                    let second_msg = second_err.to_string();
                    append_log(
                        data_dir,
                        &format!("[updater] direct no-proxy check failed: {}", second_msg),
                    );
                    if first_msg == second_msg {
                        Err(format!("Failed to check for updates: {}", first_msg))
                    } else {
                        Err(format!(
                            "Failed to check for updates: {} | Direct retry: {}",
                            first_msg, second_msg
                        ))
                    }
                }
            }
        }
    }
}

#[tauri::command]
async fn check_for_update(
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<UpdateCheckResponse, String> {
    let current_version = app.package_info().version.to_string();
    let data_dir = state.data_dir.clone();

    match check_update_with_fallback(&app, Duration::from_secs(15), &data_dir).await {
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
        Err(e) => Err(e),
    }
}

#[tauri::command]
async fn download_and_install_update(
    app: AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<(), String> {
    let data_dir = state.data_dir.clone();
    let update = check_update_with_fallback(&app, Duration::from_secs(300), &data_dir)
        .await?
        .ok_or_else(|| "Application is already up to date.".to_string())?;

    let mut downloaded: u64 = 0;
    let progress_app = app.clone();
    let pre_install_app = app.clone();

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
            move || {
                // Critical on Windows: stop brandyar-server.exe BEFORE NSIS runs so replacing binaries never triggers file-in-use dialogs
                kill_sidecar_if_running(&pre_install_app);
                std::thread::sleep(Duration::from_millis(600));
            },
        )
        .await
        .map_err(|e| {
            let msg = format!("Update installation failed: {}", e);
            append_log(&data_dir, &format!("[updater] {}", msg));
            msg
        })?;

    kill_sidecar_if_running(&app);
    app.restart()
}

#[tauri::command]
fn restart_desktop_app(app: AppHandle, state: tauri::State<'_, SidecarState>) {
    let port = load_or_create_config(&state.data_dir).port;
    kill_sidecar_if_running(&app);
    wait_for_port_release(port, 3000);
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Tauri v2 requires single-instance to be registered FIRST before all other plugins
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));
    }

    builder = builder
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build());

    let app = builder
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from(".brandyar-desktop-data"));
            let _ = fs::create_dir_all(&data_dir);
            let uploads_dir = data_dir.join("uploads");
            let _ = fs::create_dir_all(&uploads_dir);

            append_log(&data_dir, "=== Brandyar Desktop starting ===");

            let cfg = load_or_create_config(&data_dir);
            let session_secret = load_or_create_session_secret(&data_dir);

            let mut spawned_child: Option<CommandChild> = None;
            let mut active_lan_client_url: Option<String> = None;
            let mut lan_host_unreachable = false;

            if cfg.connection_mode == "lan_client" {
                if let Ok(valid_lan) = validate_safe_lan_url(&cfg.lan_host_url) {
                    let mut lan_ok = probe_http_health(&valid_lan, 2500);
                    if !lan_ok {
                        std::thread::sleep(Duration::from_millis(450));
                        lan_ok = probe_http_health(&valid_lan, 2500);
                    }
                    if lan_ok {
                        append_log(
                            &data_dir,
                            &format!(
                                "[startup] LAN client mode active; host reachable at {} (skipping local sidecar)",
                                valid_lan
                            ),
                        );
                        active_lan_client_url = Some(valid_lan);
                    } else {
                        append_log(
                            &data_dir,
                            &format!(
                                "[startup] LAN host unreachable at {}; falling back to local sidecar for recovery UI (keeping saved lan_client mode)",
                                valid_lan
                            ),
                        );
                        lan_host_unreachable = true;
                    }
                } else {
                    lan_host_unreachable = true;
                }
            }

            let skip_local_sidecar =
                active_lan_client_url.is_some() || cfg.connection_mode == "online";

            #[cfg(not(debug_assertions))]
            if !skip_local_sidecar {
                // Reclaim port if a previous sidecar survived a forced close or installer update
                kill_orphan_sidecars();
                wait_for_port_release(cfg.port, 3000);

                let bind_host = if cfg.lan_enabled {
                    "0.0.0.0"
                } else {
                    "127.0.0.1"
                };

                let resource_dir = app
                    .path()
                    .resource_dir()
                    .unwrap_or_else(|_| data_dir.clone());
                let frontend_dir = resource_dir.join("frontend");
                let pglite_dir = resource_dir.join("pglite");

                append_log(
                    &data_dir,
                    &format!(
                        "[startup] port={} bind={} mode={} cloud={} lan_host={} resource_dir={} frontend_dir={} pglite_dir={}",
                        cfg.port,
                        bind_host,
                        cfg.connection_mode,
                        cfg.cloud_server_url,
                        cfg.lan_host_url,
                        resource_dir.display(),
                        frontend_dir.display(),
                        pglite_dir.display()
                    ),
                );

                if let Ok(exe_path) = std::env::current_exe() {
                    append_log(
                        &data_dir,
                        &format!("[startup] current_exe={}", exe_path.display()),
                    );
                }

                // Tauri bundles externalBin ("binaries/brandyar-server") directly next to the main executable
                // with the directory prefix stripped, so sidecar() MUST receive the base name "brandyar-server".
                match app.shell().sidecar("brandyar-server") {
                    Ok(cmd) => {
                        let sidecar = cmd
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
                            .env("BRANDYAR_CLOUD_URL", cfg.cloud_server_url.clone())
                            .env("SESSION_SECRET", session_secret);

                        match sidecar.spawn() {
                            Ok((mut rx, child)) => {
                                append_log(&data_dir, "[sidecar] spawned successfully");
                                spawned_child = Some(child);

                                // Keep draining stdout/stderr so pipes never close (prevents SIGPIPE)
                                let log_dir = data_dir.clone();
                                tauri::async_runtime::spawn(async move {
                                    while let Some(event) = rx.recv().await {
                                        match event {
                                            CommandEvent::Stdout(bytes) => {
                                                let msg = String::from_utf8_lossy(&bytes);
                                                append_log(
                                                    &log_dir,
                                                    &format!("[sidecar:out] {}", msg.trim_end()),
                                                );
                                            }
                                            CommandEvent::Stderr(bytes) => {
                                                let msg = String::from_utf8_lossy(&bytes);
                                                append_log(
                                                    &log_dir,
                                                    &format!("[sidecar:err] {}", msg.trim_end()),
                                                );
                                            }
                                            CommandEvent::Error(err) => {
                                                append_log(
                                                    &log_dir,
                                                    &format!("[sidecar:error] {}", err),
                                                );
                                            }
                                            CommandEvent::Terminated(payload) => {
                                                append_log(
                                                    &log_dir,
                                                    &format!(
                                                        "[sidecar:exit] code={:?} signal={:?}",
                                                        payload.code, payload.signal
                                                    ),
                                                );
                                            }
                                            _ => {}
                                        }
                                    }
                                });
                            }
                            Err(err) => {
                                append_log(
                                    &data_dir,
                                    &format!("[sidecar:spawn-error] {}", err),
                                );
                            }
                        }
                    }
                    Err(err) => {
                        append_log(
                            &data_dir,
                            &format!("[sidecar:config-error] {}", err),
                        );
                    }
                }
            }

            #[cfg(debug_assertions)]
            {
                let _ = session_secret;
                let _ = skip_local_sidecar;
            }

            let log_dir_thread = data_dir.clone();
            let startup_mode = cfg.connection_mode.clone();
            let startup_cloud_url = cfg.cloud_server_url.clone();
            app.manage(SidecarState {
                child: Mutex::new(spawned_child),
                config: Mutex::new(cfg.clone()),
                lan_host_unreachable: Mutex::new(lan_host_unreachable),
                data_dir,
            });

            let app_handle = app.handle().clone();
            let port = cfg.port;
            std::thread::spawn(move || {
                let ready = if active_lan_client_url.is_some() || startup_mode == "online" {
                    true
                } else {
                    let r = wait_for_local_server(port, 30);
                    append_log(
                        &log_dir_thread,
                        &format!("[startup] local server ready={}", r),
                    );
                    r
                };
                if let Some(window) = app_handle.get_webview_window("main") {
                    #[cfg(not(debug_assertions))]
                    {
                        let target_url = if let Some(lan_target) = active_lan_client_url.clone() {
                            lan_target
                        } else if startup_mode == "online" {
                            validate_safe_cloud_url(&startup_cloud_url)
                                .unwrap_or_else(|_| DEFAULT_CLOUD_SERVER_URL.to_string())
                        } else if lan_host_unreachable {
                            format!("http://127.0.0.1:{}/?lanHostUnreachable=1", port)
                        } else {
                            format!("http://127.0.0.1:{}", port)
                        };
                        if ready || startup_mode == "online" || active_lan_client_url.is_some() {
                            if let Ok(url) = target_url.parse() {
                                let _ = window.navigate(url);
                            }
                        }
                    }
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_boot_status,
            get_desktop_info,
            probe_lan_host,
            set_lan_sharing,
            set_desktop_connection_mode,
            stage_cloud_migration_and_switch_offline,
            set_auto_check_updates,
            check_for_update,
            download_and_install_update,
            restart_desktop_app
        ])
        .build(tauri::generate_context!())
        .expect("Error while building Brandyar Desktop application");

    app.run(|app_handle, event| {
        match event {
            RunEvent::ExitRequested { .. } | RunEvent::Exit => {
                kill_sidecar_if_running(app_handle);
            }
            RunEvent::WindowEvent {
                event: tauri::WindowEvent::Destroyed,
                ..
            } => {
                kill_sidecar_if_running(app_handle);
            }
            _ => {}
        }
    });
}
