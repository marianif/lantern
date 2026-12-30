//! Hidden WKWebView capture: renders a workspace HTML artifact to a PNG preview
//! plus a small layout report the Agent can act on.

use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CaptureHtmlResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    pub report: Value,
}

pub(crate) struct CapturedPng {
    pub png: Vec<u8>,
    pub report: String,
}

const MIN_CAPTURE_WIDTH: u32 = 160;
const MAX_CAPTURE_WIDTH: u32 = 1600;
const MIN_CAPTURE_HEIGHT: u32 = 140;
const MAX_CAPTURE_HEIGHT: u32 = 1200;
const CAPTURE_TIMEOUT: Duration = Duration::from_secs(20);

fn validate_capture_size(width: u32, height: u32) -> Result<(), String> {
    if !(MIN_CAPTURE_WIDTH..=MAX_CAPTURE_WIDTH).contains(&width) || !(MIN_CAPTURE_HEIGHT..=MAX_CAPTURE_HEIGHT).contains(&height) {
        return Err(format!(
            "Capture frames must be {MIN_CAPTURE_WIDTH}–{MAX_CAPTURE_WIDTH} × {MIN_CAPTURE_HEIGHT}–{MAX_CAPTURE_HEIGHT} px."
        ));
    }
    Ok(())
}

fn validate_source_path(raw: &str) -> Result<String, String> {
    let rel = crate::plugin_data::normalize_rel_path(raw, false)?;
    if !rel.to_ascii_lowercase().ends_with(".html") {
        return Err("Capture source must be an .html file.".into());
    }
    Ok(rel)
}

fn validate_output_path(raw: &str) -> Result<String, String> {
    let rel = crate::plugin_data::normalize_rel_path(raw, false)?;
    let mut parts = rel.split('/');
    if parts.next() != Some("previews") || parts.next().is_none() {
        return Err("Capture output must live inside previews/.".into());
    }
    if !rel.to_ascii_lowercase().ends_with(".png") {
        return Err("Capture output must be a .png file.".into());
    }
    Ok(rel)
}

/// Render `source` (relative to the plugin workspace) at the artifact frame size and save the
/// PNG preview at `output` (inside `previews/` in the same workspace).
#[tauri::command]
pub async fn plugin_capture_html(
    app: tauri::AppHandle,
    plugin_id: String,
    repo_path: String,
    source: String,
    width: u32,
    height: u32,
    output: String,
) -> Result<CaptureHtmlResult, String> {
    let _ = app;
    let root = crate::plugin_data::repository_workspace_root(&repo_path, &plugin_id)?;
    let source_rel = validate_source_path(&source)?;
    let output_rel = validate_output_path(&output)?;
    validate_capture_size(width, height)?;
    let candidate = root.join(&source_rel);
    let canonical = std::fs::canonicalize(&candidate).map_err(|_| format!("File not found: {source_rel}"))?;
    if !canonical.starts_with(&root) {
        return Err("File is outside the workspace folder.".into());
    }
    let meta = std::fs::metadata(&canonical).map_err(|_| format!("File not found: {source_rel}"))?;
    if !meta.is_file() {
        return Err("Not a file.".into());
    }
    let source_path = canonical.to_string_lossy().to_string();
    let read_root = root.to_string_lossy().to_string();
    let captured = capture_file(source_path, read_root, width, height).await?;

    let parts: Vec<&str> = output_rel.split('/').collect();
    let mut current = root.clone();
    for part in &parts[..parts.len() - 1] {
        current = crate::plugin_data::ensure_child_dir(&current, part, "The previews folder")?;
    }
    let target = current.join(parts[parts.len() - 1]);
    if let Ok(existing) = std::fs::symlink_metadata(&target) {
        if existing.file_type().is_symlink() {
            return Err("Path leaves the workspace folder.".into());
        }
        if !existing.is_file() {
            return Err("Not a file.".into());
        }
    }
    crate::plugin_data::write_atomic_bytes(&target, &captured.png, "preview image")?;
    let report = serde_json::from_str(&captured.report).unwrap_or(Value::Null);
    Ok(CaptureHtmlResult {
        path: output_rel,
        width,
        height,
        bytes: captured.png.len() as u64,
        report,
    })
}

#[cfg(target_os = "macos")]
async fn capture_file(source_path: String, read_root: String, width: u32, height: u32) -> Result<CapturedPng, String> {
    mac::capture(source_path, read_root, width, height).await
}

#[cfg(not(target_os = "macos"))]
async fn capture_file(_source_path: String, _read_root: String, _width: u32, _height: u32) -> Result<CapturedPng, String> {
    Err("Artifact capture is available on macOS only.".into())
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use block2::RcBlock;
    use dispatch2::{DispatchQueue, DispatchTime};
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
    use objc2_core_foundation::{CGPoint, CGRect, CGSize};
    use objc2_foundation::{NSDictionary, NSError, NSNumber, NSString, NSURL};
    use objc2_web_kit::{WKContentWorld, WKSnapshotConfiguration, WKWebView, WKWebViewConfiguration};
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{mpsc, Mutex, OnceLock};

    static NEXT_ID: AtomicU64 = AtomicU64::new(1);
    static SLOTS: OnceLock<Mutex<HashMap<u64, Slot>>> = OnceLock::new();

    struct Slot {
        webview: usize,
        width: f64,
        report: String,
        attempts: u32,
        done: Option<Box<dyn FnOnce(Result<CapturedPng, String>) + Send>>,
    }

    fn slots() -> &'static Mutex<HashMap<u64, Slot>> {
        SLOTS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn with_slot<T>(id: u64, f: impl FnOnce(&Slot) -> T) -> Option<T> {
        let guard = slots().lock().ok()?;
        guard.get(&id).map(f)
    }

    fn with_slot_mut<T>(id: u64, f: impl FnOnce(&mut Slot) -> T) -> Option<T> {
        let mut guard = slots().lock().ok()?;
        guard.get_mut(&id).map(f)
    }

    fn finish(id: u64, result: Result<CapturedPng, String>) {
        let slot = slots().lock().ok().and_then(|mut map| map.remove(&id));
        if let Some(mut slot) = slot {
            let ptr = slot.webview;
            // Release the WKWebView after the current WebKit callback returns.
            let _ = DispatchQueue::main().exec_async(move || unsafe {
                let _ = Retained::from_raw(ptr as *mut WKWebView);
            });
            if let Some(done) = slot.done.take() {
                done(result);
            }
        }
    }

    fn after(millis: u64, work: impl FnOnce() + Send + 'static) {
        if let Ok(when) = DispatchTime::try_from(Duration::from_millis(millis)) {
            let _ = DispatchQueue::main().after(when, work);
        }
    }

    const METRICS_JS: &str = r#"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { await document.fonts.ready; } catch (e) {}
const imgs = Array.from(document.images || []);
await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => {
  img.addEventListener('load', resolve, { once: true });
  img.addEventListener('error', resolve, { once: true });
  setTimeout(resolve, 4000);
})));
await sleep(300);
const vw = window.innerWidth;
const vh = window.innerHeight;
const de = document.documentElement;
const body = document.body;
const visible = (el) => {
  const s = getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const labelOf = (el) => {
  const raw = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.tagName.toLowerCase();
  return String(raw).replace(/\s+/g, ' ').trim().slice(0, 28) || el.tagName.toLowerCase();
};
const round = (n) => Math.round(n);
const smallTap = [];
for (const el of Array.from(document.querySelectorAll('a,button,input,select,textarea,[role="button"],[onclick]'))) {
  if (!visible(el)) continue;
  const r = el.getBoundingClientRect();
  if (r.width < 44 || r.height < 44) smallTap.push(labelOf(el) + ' ' + round(r.width) + '×' + round(r.height));
}
const tiny = [];
let tinyCount = 0;
for (const el of Array.from(document.querySelectorAll('body *'))) {
  if (!visible(el)) continue;
  let hasText = false;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3 && node.textContent && node.textContent.trim()) { hasText = true; break; }
  }
  if (!hasText) continue;
  const fs = parseFloat(getComputedStyle(el).fontSize);
  if (fs > 0 && fs < 12) {
    tinyCount += 1;
    if (tiny.length < 5) tiny.push(labelOf(el) + ' ' + round(fs) + 'px');
  }
}
const wide = [];
for (const el of Array.from(document.querySelectorAll('body *'))) {
  if (!visible(el)) continue;
  const r = el.getBoundingClientRect();
  if (r.right > vw + 1 || r.left < -1) {
    if (wide.length < 5) wide.push(labelOf(el) + ' ' + round(r.left) + '→' + round(r.right));
  }
}
const broken = [];
for (const img of imgs) {
  if (img.complete && img.naturalWidth === 0 && (img.getAttribute('src') || img.currentSrc)) broken.push(String(img.getAttribute('src') || '').slice(0, 60));
}
const report = {
  viewport: vw + '×' + vh,
  document: round(de.scrollWidth) + '×' + round(de.scrollHeight),
  horizontalScroll: de.scrollWidth > vw + 1,
  overflowElements: wide,
  smallTapTargets: smallTap.slice(0, 8),
  smallTapTargetCount: smallTap.length,
  tinyTextCount: tinyCount,
  tinyText: tiny,
  imageCount: imgs.length,
  brokenImages: broken,
  bodyEmpty: !body || String(body.innerText || '').trim().length === 0,
  textLength: body ? String(body.innerText || '').trim().length : 0
};
return JSON.stringify(report);
"#;

    pub async fn capture(source_path: String, read_root: String, width: u32, height: u32) -> Result<CapturedPng, String> {
        let (tx, rx) = mpsc::channel();
        start(source_path, read_root, width, height, move |result| {
            let _ = tx.send(result);
        });
        tauri::async_runtime::spawn_blocking(move || {
            rx.recv_timeout(CAPTURE_TIMEOUT).unwrap_or_else(|_| Err("The preview capture timed out.".into()))
        })
        .await
        .map_err(|error| format!("Capture task failed: {error}"))?
    }

    /// Start a capture on the main queue; `done` receives the result on the main thread.
    pub fn start(source_path: String, read_root: String, width: u32, height: u32, done: impl FnOnce(Result<CapturedPng, String>) + Send + 'static) {
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let _ = DispatchQueue::main().exec_async(move || unsafe {
            let Some(_mtm) = MainThreadMarker::new() else {
                done(Err("Capture needs the main thread.".into()));
                return;
            };
            let mtm = MainThreadMarker::new().unwrap();
            let config = WKWebViewConfiguration::new(mtm);
            let frame = CGRect::new(CGPoint::new(0.0, 0.0), CGSize::new(width as f64, height as f64));
            let webview = WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), frame, &config);
            let file_url = NSURL::fileURLWithPath(&NSString::from_str(&source_path));
            let root_url = NSURL::fileURLWithPath(&NSString::from_str(&read_root));
            webview.loadFileURL_allowingReadAccessToURL(&file_url, &root_url);
            let ptr = Retained::into_raw(webview) as usize;
            let slot = Slot {
                webview: ptr,
                width: width as f64,
                report: String::new(),
                attempts: 0,
                done: Some(Box::new(done)),
            };
            let insert = slots().lock().map(|mut map| map.insert(id, slot));
            if insert.is_err() {
                let _ = DispatchQueue::main().exec_async(move || {
                    let _ = Retained::from_raw(ptr as *mut WKWebView);
                });
                return;
            }
            after(18_000, move || finish(id, Err("The preview capture timed out.".into())));
            schedule_metrics(id, 900);
        });
    }

    fn schedule_metrics(id: u64, delay_ms: u64) {
        after(delay_ms, move || run_metrics(id));
    }

    fn run_metrics(id: u64) {
        let Some(webview_ptr) = with_slot(id, |slot| slot.webview) else { return; };
        let attempts = with_slot_mut(id, |slot| {
            slot.attempts += 1;
            slot.attempts
        })
        .unwrap_or(0);
        unsafe {
            let Some(mtm) = MainThreadMarker::new() else {
                finish(id, Err("Capture needs the main thread.".into()));
                return;
            };
            let webview = &*(webview_ptr as *mut WKWebView);
            let world = WKContentWorld::pageWorld(mtm);
            let body = NSString::from_str(METRICS_JS);
            let handler = RcBlock::new(move |result: *mut AnyObject, error: *mut NSError| {
                if !error.is_null() || result.is_null() {
                    if attempts < 4 {
                        schedule_metrics(id, 400);
                    } else {
                        schedule_snapshot(id);
                    }
                    return;
                }
                let text = (&*(result as *mut NSString)).to_string();
                with_slot_mut(id, |slot| {
                    slot.report = text;
                });
                schedule_snapshot(id);
            });
            webview.callAsyncJavaScript_arguments_inFrame_inContentWorld_completionHandler(&body, None, None, &world, Some(&handler));
        }
    }

    fn schedule_snapshot(id: u64) {
        let Some(webview_ptr) = with_slot(id, |slot| slot.webview) else { return; };
        let width = with_slot(id, |slot| slot.width).unwrap_or(390.0);
        unsafe {
            let Some(mtm) = MainThreadMarker::new() else {
                finish(id, Err("Capture needs the main thread.".into()));
                return;
            };
            let webview = &*(webview_ptr as *mut WKWebView);
            let config = WKSnapshotConfiguration::new(mtm);
            config.setSnapshotWidth(Some(&NSNumber::new_f64(width)));
            let handler = RcBlock::new(move |image: *mut NSImage, error: *mut NSError| {
                if image.is_null() {
                    let message = if error.is_null() {
                        "Snapshot failed.".to_string()
                    } else {
                        (&*error).localizedDescription().to_string()
                    };
                    finish(id, Err(format!("The preview capture failed: {message}")));
                    return;
                }
                let report = with_slot(id, |slot| slot.report.clone()).unwrap_or_default();
                match image_to_png(&*image) {
                    Ok(png) => finish(id, Ok(CapturedPng { png, report })),
                    Err(error) => finish(id, Err(error)),
                }
            });
            webview.takeSnapshotWithConfiguration_completionHandler(Some(&config), &handler);
        }
    }

    fn image_to_png(image: &NSImage) -> Result<Vec<u8>, String> {
        let tiff = image.TIFFRepresentation().ok_or_else(|| "The preview snapshot could not be encoded.".to_string())?;
        let rep = NSBitmapImageRep::imageRepWithData(&tiff).ok_or_else(|| "The preview snapshot could not be decoded.".to_string())?;
        let props = NSDictionary::new();
        let data = unsafe { rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &props) }
            .ok_or_else(|| "The preview snapshot could not be encoded as PNG.".to_string())?;
        Ok(data.to_vec())
    }
}

/// Used by the desktop capture probe example; keeps the rendering path testable outside Tauri.
#[cfg(target_os = "macos")]
pub fn start_probe(
    source_path: String,
    read_root: String,
    width: u32,
    height: u32,
    done: impl FnOnce(Result<(Vec<u8>, String), String>) + Send + 'static,
) {
    mac::start(source_path, read_root, width, height, move |result| {
        done(result.map(|captured| (captured.png, captured.report)));
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_validates_sizes_paths_and_output() {
        assert!(validate_capture_size(390, 844).is_ok());
        assert!(validate_capture_size(160, 140).is_ok());
        assert!(validate_capture_size(159, 844).is_err());
        assert!(validate_capture_size(390, 139).is_err());
        assert!(validate_capture_size(1601, 844).is_err());
        assert!(validate_capture_size(390, 1201).is_err());

        assert_eq!(validate_source_path("artifacts/home/index.html").unwrap(), "artifacts/home/index.html");
        assert!(validate_source_path("artifacts/home/index.css").is_err());
        assert!(validate_source_path("../outside.html").is_err());
        assert!(validate_source_path("/abs/index.html").is_err());

        assert_eq!(validate_output_path("previews/home.png").unwrap(), "previews/home.png");
        assert_eq!(validate_output_path("previews/components/btn-solid.png").unwrap(), "previews/components/btn-solid.png");
        assert!(validate_output_path("artifacts/home/index.png").is_err());
        assert!(validate_output_path("previews/").is_err());
        assert!(validate_output_path("previews/home.jpg").is_err());
        assert!(validate_output_path("previews/../home.png").is_err());
        assert!(validate_output_path("home.png").is_err());
    }
}
