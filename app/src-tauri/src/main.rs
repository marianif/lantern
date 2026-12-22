// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().skip(1).any(|arg| arg == "--plugin-host") {
        std::process::exit(lantern_lib::plugin_host::run_from_stdio());
    }
    lantern_lib::run();
}
