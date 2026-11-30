use windows::Win32::Media::Audio::{
    eMultimedia,
    eRender,
    IMMDeviceEnumerator,
    MMDeviceEnumerator,
};

use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;

use windows::Win32::System::Com::{
    CoCreateInstance,
    CoInitializeEx,
    CoUninitialize,
    CLSCTX_ALL,
    COINIT_MULTITHREADED,
};

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{
    atomic::{AtomicBool, AtomicI32, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State};
use tauri_plugin_global_shortcut::{
    Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
};

use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

fn with_audio_endpoint<T>(
    action: impl FnOnce(&IAudioEndpointVolume) -> windows::core::Result<T>,
) -> Result<T, String> {
    unsafe {
        let init_result = CoInitializeEx(None, COINIT_MULTITHREADED);

        if init_result.is_err() {
            return Err(format!("COM initialization failed: {init_result:?}"));
        }

        let result = (|| {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(
                    &MMDeviceEnumerator,
                    None,
                    CLSCTX_ALL,
                )?;

            let device = enumerator.GetDefaultAudioEndpoint(
                eRender,
                eMultimedia,
            )?;

        let endpoint: IAudioEndpointVolume =
    device.Activate(
        CLSCTX_ALL,
        None::<*const windows::Win32::System::Com::StructuredStorage::PROPVARIANT>,
    )?;

            action(&endpoint)
        })();

        CoUninitialize();

        result.map_err(|error| error.to_string())
    }
}

#[tauri::command]
fn get_system_volume() -> Result<f32, String> {
    with_audio_endpoint(|endpoint| unsafe {
        endpoint.GetMasterVolumeLevelScalar()
    })
}

#[tauri::command]
fn set_system_volume(volume: f32) -> Result<(), String> {
    let volume = volume.clamp(0.0, 1.0);

    with_audio_endpoint(|endpoint| unsafe {
        endpoint.SetMasterVolumeLevelScalar(volume, std::ptr::null())
    })
}


fn run_powershell(script: &str) -> Result<String, String> {
    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script])
        .output()
        .map_err(|error| format!("Could not start PowerShell: {}", error))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn get_system_brightness() -> Result<i32, String> {
    let script = r#"(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1 -ExpandProperty CurrentBrightness)"#;
    let output = run_powershell(script)?;
    output.parse::<i32>().map_err(|_| {
        "Windows did not return a brightness value. The display may not support WMI brightness control.".to_string()
    })
}

fn set_system_brightness(brightness: i32) -> Result<(), String> {
    let value = brightness.clamp(0, 100);
    let script = format!(
        "Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | ForEach-Object {{ Invoke-CimMethod -InputObject $_ -MethodName WmiSetBrightness -Arguments @{{Timeout=1; Brightness={}}} | Out-Null }}",
        value
    );
    run_powershell(&script).map(|_| ())
}

const CENTER_DEAD_ZONE: f64 = 84.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherConfig {
    items: Vec<LauncherItem>,
    #[serde(default)]
    preferences: OrbitPreferences,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct OrbitPreferences {
    #[serde(default = "default_sensitivity")]
    volume_sensitivity: i32,
    #[serde(default = "default_sensitivity")]
    brightness_sensitivity: i32,
    #[serde(default = "default_accent")]
    accent_color: String,
    #[serde(default = "default_animations")]
    animations: bool,
}

fn default_sensitivity() -> i32 { 4 }
fn default_accent() -> String { "#8b7cff".to_string() }
fn default_animations() -> bool { true }

impl Default for OrbitPreferences {
    fn default() -> Self {
        Self {
            volume_sensitivity: default_sensitivity(),
            brightness_sensitivity: default_sensitivity(),
            accent_color: default_accent(),
            animations: default_animations(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherItem {
    id: String,
    label: String,
    target: String,
    enabled: bool,
}

struct ConfigState {
    path: PathBuf,
    config: Arc<Mutex<LauncherConfig>>,
}

#[tauri::command]
fn get_launcher_config(
    state: State<'_, ConfigState>,
) -> Result<LauncherConfig, String> {
    state
        .config
        .lock()
        .map(|config| config.clone())
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn save_launcher_config(
    config: LauncherConfig,
    state: State<'_, ConfigState>,
) -> Result<(), String> {
    if config.items.len() != 8 {
        return Err("Orbit must have exactly 8 radial sections.".into());
    }

    for item in &config.items {
        if item.id.trim().is_empty() || item.label.trim().is_empty() {
            return Err("Every section needs an ID and a label.".into());
        }
    }

    if !(1..=12).contains(&config.preferences.volume_sensitivity)
        || !(1..=12).contains(&config.preferences.brightness_sensitivity)
    {
        return Err("Control sensitivity must be between 1 and 12.".into());
    }

    if !config.preferences.accent_color.starts_with('#')
        || config.preferences.accent_color.len() != 7
    {
        return Err("Accent colour must be a six-digit hex colour.".into());
    }

    let contents = serde_json::to_string_pretty(&config)
        .map_err(|error| error.to_string())?;

    let temporary_path = state.path.with_extension("json.tmp");

    fs::write(&temporary_path, contents)
        .map_err(|error| format!("Could not write configuration: {}", error))?;

    fs::rename(&temporary_path, &state.path)
        .map_err(|error| format!("Could not replace configuration: {}", error))?;

    let mut current = state.config
        .lock()
        .map_err(|error| error.to_string())?;

    *current = config;

    println!("ORBIT: Configuration saved successfully");

    Ok(())
}

fn load_config(
    config_path: &PathBuf,
) -> Result<LauncherConfig, Box<dyn std::error::Error>> {
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent)?;
    }

    if !config_path.exists() {
        let default_config = include_str!("../orbit-config.json");
        fs::write(config_path, default_config)?;
        println!("ORBIT: Created default configuration");
    }

    let contents = fs::read_to_string(config_path)?;
    let config: LauncherConfig = serde_json::from_str(&contents)?;

    if config.items.len() != 8 {
        return Err("Orbit configuration must contain exactly 8 items".into());
    }

    Ok(config)
}

fn launch_target(target: &str) -> Result<(), String> {
    let target = target.trim();

    if target.is_empty() {
        return Err("No application target configured".into());
    }

    Command::new("cmd")
        .args(["/C", "start", "", target])
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Could not launch '{}': {}", target, error))
}

fn launch_selected(config: &LauncherConfig, index: i32) {
    if index < 0 || index >= config.items.len() as i32 {
        println!("ORBIT: No section selected");
        return;
    }

    let item = &config.items[index as usize];

    if !item.enabled || item.target.trim().is_empty() {
        println!("ORBIT: '{}' is disabled or has no target", item.label);
        return;
    }

    match launch_target(&item.target) {
        Ok(()) => println!("ORBIT: Launched {} ({})", item.label, item.id),
        Err(error) => eprintln!("ORBIT: {}", error),
    }
}

fn get_mouse_position() -> Option<(i32, i32)> {
    let mut point = POINT::default();

    unsafe {
        if GetCursorPos(&mut point) != 0 {
            Some((point.x, point.y))
        } else {
            None
        }
    }
}

fn calculate_direction(
    mouse_x: i32,
    mouse_y: i32,
    center_x: i32,
    center_y: i32,
) -> i32 {
    let dx = (mouse_x - center_x) as f64;
    let dy = (mouse_y - center_y) as f64;

    let distance = (dx * dx + dy * dy).sqrt();

    if distance < CENTER_DEAD_ZONE {
        return -1;
    }

    let angle = dy.atan2(dx);

    (((((angle + std::f64::consts::FRAC_PI_2)
        / std::f64::consts::FRAC_PI_4)
        .round() as i32)
        + 8)
        % 8)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let active = Arc::new(AtomicBool::new(false));
    let origin = Arc::new(Mutex::new((0_i32, 0_i32)));
    let last_direction = Arc::new(AtomicI32::new(-2));
    // 0 = idle, 1 = radial launcher, 2 = volume dial, 3 = brightness dial
    let control_mode = Arc::new(AtomicI32::new(0));
    let volume_origin_x = Arc::new(AtomicI32::new(0));
    let volume_start = Arc::new(AtomicI32::new(50));
    let last_volume = Arc::new(AtomicI32::new(-1));
    let brightness_origin_x = Arc::new(AtomicI32::new(0));
    let brightness_start = Arc::new(AtomicI32::new(50));
    let last_brightness = Arc::new(AtomicI32::new(-1));

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let config_path = app
                .path()
                .app_config_dir()?
                .join("orbit-config.json");

            let loaded_config = load_config(&config_path)?;

            let config = Arc::new(Mutex::new(loaded_config));

            app.manage(ConfigState {
                path: config_path.clone(),
                config: Arc::clone(&config),
            });

            println!("ORBIT: Loaded configuration from {:?}", config_path);

            let active_handler = Arc::clone(&active);
            let origin_handler = Arc::clone(&origin);
            let last_handler = Arc::clone(&last_direction);
            let config_handler = Arc::clone(&config);
            let mode_handler = Arc::clone(&control_mode);
            let volume_x_handler = Arc::clone(&volume_origin_x);
            let volume_start_handler = Arc::clone(&volume_start);
            let last_volume_handler = Arc::clone(&last_volume);
            let brightness_x_handler = Arc::clone(&brightness_origin_x);
            let brightness_start_handler = Arc::clone(&brightness_start);
            let last_brightness_handler = Arc::clone(&last_brightness);

            let shortcut_plugin =
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(move |app, shortcut, event| {
                        if shortcut.matches(
                            Modifiers::ALT | Modifiers::SHIFT,
                            Code::KeyN,
                        ) {
                            if event.state() == ShortcutState::Pressed {
                                if let Some(settings) =
                                    app.get_webview_window("settings")
                                {
                                    let _ = settings.show();
                                    let _ = settings.set_focus();
                                }
                            }
                            return;
                        }

                        // Alt + B: hold-to-adjust built-in display brightness.
                        if shortcut.matches(Modifiers::ALT, Code::KeyB) {
                            if let Some(window) = app.get_webview_window("main") {
                                match event.state() {
                                    ShortcutState::Pressed => {
                                        if active_handler.load(Ordering::SeqCst)
                                            || mode_handler.compare_exchange(
                                                0, 3, Ordering::SeqCst, Ordering::SeqCst
                                            ).is_err()
                                        {
                                            return;
                                        }

                                        if let Some((x, y)) = get_mouse_position() {
                                            brightness_x_handler.store(x, Ordering::SeqCst);

                                            match get_system_brightness() {
                                                Ok(initial) => {
                                                    brightness_start_handler.store(initial, Ordering::SeqCst);
                                                    let _ = app.emit("orbit-control-value", initial);
                                                }
                                                Err(error) => {
                                                    eprintln!("ORBIT: Could not read brightness: {}", error);
                                                    mode_handler.store(0, Ordering::SeqCst);
                                                    return;
                                                }
                                            }

                                            if let Ok(size) = window.outer_size() {
                                                let position = tauri::PhysicalPosition::new(
                                                    x - (size.width as i32 / 2),
                                                    y - (size.height as i32 / 2),
                                                );
                                                let _ = window.set_position(position);
                                            }
                                        } else {
                                            mode_handler.store(0, Ordering::SeqCst);
                                            return;
                                        }

                                        last_brightness_handler.store(-1, Ordering::SeqCst);
                                        let _ = app.emit("orbit-control-mode", "brightness");
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                        println!("ORBIT: Brightness dial activated");
                                    }
                                    ShortcutState::Released => {
                                        if mode_handler.swap(0, Ordering::SeqCst) == 3 {
                                            let _ = window.hide();
                                            let _ = app.emit("orbit-control-mode", "none");
                                            println!("ORBIT: Brightness dial closed");
                                        }
                                    }
                                }
                            }
                            return;
                        }

                        // Alt + V: hold-to-adjust system volume.
                        if shortcut.matches(Modifiers::ALT, Code::KeyV) {
                            if let Some(window) = app.get_webview_window("main") {
                                match event.state() {
                                    ShortcutState::Pressed => {
                                        if active_handler.load(Ordering::SeqCst)
                                            || mode_handler.compare_exchange(
                                                0, 2, Ordering::SeqCst, Ordering::SeqCst
                                            ).is_err()
                                        {
                                            return;
                                        }

                                        if let Some((x, y)) = get_mouse_position() {
                                            volume_x_handler.store(x, Ordering::SeqCst);

                                            if let Ok(current) = get_system_volume() {
                                                let initial = (current * 100.0).round() as i32;
                                                volume_start_handler.store(initial, Ordering::SeqCst);
                                                let _ = app.emit("orbit-control-value", initial);
                                            }

                                            if let Ok(size) = window.outer_size() {
                                                let position = tauri::PhysicalPosition::new(
                                                    x - (size.width as i32 / 2),
                                                    y - (size.height as i32 / 2),
                                                );
                                                let _ = window.set_position(position);
                                            }
                                        }

                                        last_volume_handler.store(-1, Ordering::SeqCst);
                                        let _ = app.emit("orbit-control-mode", "volume");
                                        let _ = window.show();
                                        let _ = window.set_focus();
                                        println!("ORBIT: Volume dial activated");
                                    }
                                    ShortcutState::Released => {
                                        if mode_handler.swap(0, Ordering::SeqCst) == 2 {
                                            let _ = window.hide();
                                            let _ = app.emit("orbit-control-mode", "none");
                                            println!("ORBIT: Volume dial closed");
                                        }
                                    }
                                }
                            }
                            return;
                        }

                        if !shortcut.matches(Modifiers::ALT, Code::KeyN) {
                            return;
                        }

                        if let Some(window) = app.get_webview_window("main") {
                            match event.state() {
                                ShortcutState::Pressed => {
                                    if mode_handler.load(Ordering::SeqCst) != 0 {
                                        return;
                                    }
                                    if active_handler.swap(true, Ordering::SeqCst) {
                                        return;
                                    }

                                    if let Some((x, y)) = get_mouse_position() {
                                        *origin_handler.lock().unwrap() = (x, y);

                                        if let Ok(size) = window.outer_size() {
                                            let position =
                                                tauri::PhysicalPosition::new(
                                                    x - (size.width as i32 / 2),
                                                    y - (size.height as i32 / 2),
                                                );

                                            let _ = window.set_position(position);
                                        }
                                    }

                                    last_handler.store(-2, Ordering::SeqCst);

                                    mode_handler.store(1, Ordering::SeqCst);
                                    let _ = app.emit("orbit-control-mode", "radial");
                                    let _ = window.show();

                                    println!("ORBIT: Overlay activated");
                                }

                                ShortcutState::Released => {
                                    active_handler.store(false, Ordering::SeqCst);

                                    let (center_x, center_y) =
                                        *origin_handler.lock().unwrap();

                                    let selected = get_mouse_position()
                                        .map(|(x, y)| {
                                            calculate_direction(
                                                x,
                                                y,
                                                center_x,
                                                center_y,
                                            )
                                        })
                                        .unwrap_or_else(|| {
                                            last_handler.load(Ordering::SeqCst)
                                        });

                                    last_handler.store(selected, Ordering::SeqCst);

                                    mode_handler.store(0, Ordering::SeqCst);
                                    let _ = window.hide();
                                    let _ = app.emit("orbit-control-mode", "none");

                                    if let Ok(current_config) =
                                        config_handler.lock()
                                    {
                                        launch_selected(&current_config, selected);
                                    }
                                }
                            }
                        }
                    })
                    .build();

            app.handle().plugin(shortcut_plugin)?;

            app.global_shortcut().register(
                Shortcut::new(Some(Modifiers::ALT), Code::KeyN),
            )?;

            app.global_shortcut().register(
                Shortcut::new(Some(Modifiers::ALT), Code::KeyV),
            )?;

            app.global_shortcut().register(
                Shortcut::new(Some(Modifiers::ALT), Code::KeyB),
            )?;

            app.global_shortcut().register(
                Shortcut::new(
                    Some(Modifiers::ALT | Modifiers::SHIFT),
                    Code::KeyN,
                ),
            )?;

            let app_handle = app.handle().clone();
            let config_tracker = Arc::clone(&config);
            let active_tracker = Arc::clone(&active);
            let origin_tracker = Arc::clone(&origin);
            let last_tracker = Arc::clone(&last_direction);
            let mode_tracker = Arc::clone(&control_mode);
            let volume_x_tracker = Arc::clone(&volume_origin_x);
            let volume_start_tracker = Arc::clone(&volume_start);
            let last_volume_tracker = Arc::clone(&last_volume);
            let brightness_x_tracker = Arc::clone(&brightness_origin_x);
            let brightness_start_tracker = Arc::clone(&brightness_start);
            let last_brightness_tracker = Arc::clone(&last_brightness);

            thread::spawn(move || {
                loop {
                    if mode_tracker.load(Ordering::SeqCst) == 3 {
                        if let Some((mouse_x, _)) = get_mouse_position() {
                            let start_x = brightness_x_tracker.load(Ordering::SeqCst);
                            let initial = brightness_start_tracker.load(Ordering::SeqCst);
                            let sensitivity = config_tracker
                                .lock()
                                .map(|config| config.preferences.volume_sensitivity)
                                .unwrap_or(4)
                                .max(1);
                            let delta = ((mouse_x - start_x) as f64 / sensitivity as f64).round() as i32;
                            let adjusted = (initial + delta).clamp(0, 100);
                            let previous = last_brightness_tracker.swap(adjusted, Ordering::SeqCst);

                            if previous != adjusted {
                                match set_system_brightness(adjusted) {
                                    Ok(()) => {
                                        let _ = app_handle.emit("orbit-control-value", adjusted);
                                    }
                                    Err(error) => eprintln!("ORBIT: Brightness adjustment failed: {}", error),
                                }
                            }
                        }
                    }

                    if mode_tracker.load(Ordering::SeqCst) == 2 {
                        if let Some((mouse_x, _)) = get_mouse_position() {
                            let start_x = volume_x_tracker.load(Ordering::SeqCst);
                            let initial = volume_start_tracker.load(Ordering::SeqCst);
                            let sensitivity = config_tracker
                                .lock()
                                .map(|config| config.preferences.volume_sensitivity)
                                .unwrap_or(4)
                                .max(1);
                            let delta = ((mouse_x - start_x) as f64 / sensitivity as f64).round() as i32;
                            let adjusted = (initial + delta).clamp(0, 100);
                            let previous = last_volume_tracker.swap(adjusted, Ordering::SeqCst);

                            if previous != adjusted {
                                match set_system_volume(adjusted as f32 / 100.0) {
                                    Ok(()) => {
                                        let _ = app_handle.emit("orbit-control-value", adjusted);
                                    }
                                    Err(error) => eprintln!("ORBIT: Volume adjustment failed: {}", error),
                                }
                            }
                        }
                    }

                    if active_tracker.load(Ordering::SeqCst) {
                        if let Some((mouse_x, mouse_y)) = get_mouse_position() {
                            let (center_x, center_y) =
                                *origin_tracker.lock().unwrap();

                            let direction = calculate_direction(
                                mouse_x,
                                mouse_y,
                                center_x,
                                center_y,
                            );

                            let previous = last_tracker.swap(
                                direction,
                                Ordering::SeqCst,
                            );

                            if previous != direction {
                                let _ = app_handle.emit(
                                    "orbit-direction",
                                    direction,
                                );
                            }
                        }
                    }

                    thread::sleep(Duration::from_millis(16));
                }
            });

            println!("ORBIT: Global shortcut and mouse tracker ready!");

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
        greet,
        get_launcher_config,
        save_launcher_config,
        get_system_volume,
        set_system_volume
        ])
        .run(tauri::generate_context!())
        .expect("error while running Orbit");
}
