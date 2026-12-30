//! Manual probe for the native HTML capture: renders a file in a hidden WKWebView,
//! saves the PNG and prints the layout report. Usage:
//!   cargo run --example capture_probe -- <file.html> <readRoot> <width> <height> <out.png>

#[cfg(target_os = "macos")]
fn main() {
    use objc2_foundation::{NSDate, NSRunLoop};
    use std::sync::mpsc;
    use std::time::{Duration, Instant};

    let args: Vec<String> = std::env::args().collect();
    if args.len() < 6 {
        eprintln!("usage: capture_probe <file.html> <readRoot> <width> <height> <out.png>");
        std::process::exit(2);
    }
    let file = args[1].clone();
    let root = args[2].clone();
    let width: u32 = args[3].parse().expect("width");
    let height: u32 = args[4].parse().expect("height");
    let out = args[5].clone();
    let (tx, rx) = mpsc::channel();
    lantern_lib::snapshot::start_probe(file, root, width, height, move |result| {
        let _ = tx.send(result);
    });
    let run_loop = NSRunLoop::currentRunLoop();
    let started = Instant::now();
    let received = loop {
        match rx.try_recv() {
            Ok(value) => break Some(value),
            Err(mpsc::TryRecvError::Disconnected) => break None,
            Err(mpsc::TryRecvError::Empty) => {}
        }
        if started.elapsed() > Duration::from_secs(20) {
            break None;
        }
        run_loop.runUntilDate(&NSDate::dateWithTimeIntervalSinceNow(0.05));
    };
    match received {
        Some(Ok((png, report))) => {
            std::fs::write(&out, &png).expect("write png");
            println!("PNG {} bytes -> {}", png.len(), out);
            println!("{}", report);
        }
        Some(Err(error)) => {
            eprintln!("capture failed: {error}");
            std::process::exit(1);
        }
        None => {
            eprintln!("capture timed out");
            std::process::exit(1);
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn main() {
    eprintln!("capture_probe is macOS only");
}
