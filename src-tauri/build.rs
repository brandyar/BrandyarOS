fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "get_desktop_boot_status",
                "get_desktop_info",
                "probe_lan_host",
                "set_lan_sharing",
                "set_desktop_connection_mode",
                "stage_cloud_migration_and_switch_offline",
                "set_auto_check_updates",
                "check_for_update",
                "download_and_install_update",
                "restart_desktop_app",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
