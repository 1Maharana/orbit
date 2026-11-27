
use std::sync::{
    atomic::{AtomicBool, AtomicI32, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;

use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{
    Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
};

use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

const CENTER_DEAD_ZONE: f64 = 84.0;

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

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let active_handler = Arc::clone(&active);
            let origin_handler = Arc::clone(&origin);
            let last_handler = Arc::clone(&last_direction);

            let shortcut_plugin =
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(move |app, shortcut, event| {
                        if !shortcut.matches(Modifiers::ALT, Code::KeyN) {
                            return;
                        }

                        if let Some(window) = app.get_webview_window("main") {
                            match event.state() {
                                ShortcutState::Pressed => {
                                    // Ignore repeated key-down events.
                                    if active_handler.swap(true, Ordering::SeqCst) {
                                        return;
                                    }

                                    if let Some((x, y)) = get_mouse_position() {
                                        *origin_handler.lock().unwrap() = (x, y);

                                        // Center the overlay on the cursor.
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

                                    let _ = window.show();

                                    println!("ORBIT: Overlay activated");
                                }

                                ShortcutState::Released => {
                                    active_handler.store(false, Ordering::SeqCst);

                                    let _ = window.hide();

                                    println!("ORBIT: Overlay hidden");
                                }
                            }
                        }
                    })
                    .build();

            app.handle().plugin(shortcut_plugin)?;

            app.global_shortcut().register(
                Shortcut::new(Some(Modifiers::ALT), Code::KeyN),
            )?;

            // Start the native global mouse tracker.
            let app_handle = app.handle().clone();
            let active_tracker = Arc::clone(&active);
            let origin_tracker = Arc::clone(&origin);
            let last_tracker = Arc::clone(&last_direction);

            thread::spawn(move || {
                loop {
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

                            // Send an event only when the direction changes.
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
        .invoke_handler(tauri::generate_handler![greet])
        .run(tauri::generate_context!())
        .expect("error while running Orbit");
}
