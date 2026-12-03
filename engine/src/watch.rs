//! Watches a folder and everything in it, for the window's file list and the agents' boards. Changes are gathered
//! for `batch_ms` after the first one and sent as one event line with the changed paths (relative, `/` between
//! parts, each once, in the order first seen). Paths inside an ignored folder are dropped here, so a burst in
//! node_modules or target never reaches Electron. Events are written by a thread of the watch's own, through the
//! `Sink` main.rs shares with the replies, so a long request doesn't hold them up.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::{recommended_watcher, RecommendedWatcher, RecursiveMode, Watcher};
use serde_json::json;

/// Where event lines go: one whole JSON line per call, without the newline.
pub type Sink = Arc<dyn Fn(&str) + Send + Sync>;

/// `path` relative to `root`, with `/` between its parts. None for root itself or a path outside it.
fn rel(root: &Path, path: &Path) -> Option<String> {
    let r = path.strip_prefix(root).ok()?;
    let parts: Vec<String> = r.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    if parts.is_empty() { None } else { Some(parts.join("/")) }
}

#[derive(Default)]
pub struct Watches { next: Mutex<u64>, live: Mutex<HashMap<u64, RecommendedWatcher>> }

/// Whether a relative path is in (or is) an ignored folder.
pub fn ignored(rel: &str, ignore_dirs: &HashSet<String>) -> bool {
    rel.split('/').any(|part| ignore_dirs.contains(part))
}

impl Watches {
    /// Starts watching `root`. Events name the returned number: `{"event":"changed","watch":n,"paths":[...]}`, and
    /// `{"event":"lost","watch":n,"error":"..."}` once if the watch fails (it is then over).
    pub fn start(&self, root: PathBuf, ignore_dirs: HashSet<String>, batch_ms: u64, out: Sink) -> Result<u64, String> {
        let n = { let mut next = self.next.lock().unwrap_or_else(|e| e.into_inner()); *next += 1; *next };
        let (tx, rx) = channel::<notify::Result<notify::Event>>();
        let mut watcher = recommended_watcher(move |ev| { let _ = tx.send(ev); }).map_err(|e| e.to_string())?;
        watcher.watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
        let canon = std::fs::canonicalize(&root).ok();
        let relative = move |p: &Path| rel(&root, p).or_else(|| canon.as_deref().and_then(|c| rel(c, p)));
        std::thread::spawn(move || {
            let batch = Duration::from_millis(batch_ms);
            // Ends when the watcher is dropped (unwatch), which drops the sender.
            while let Ok(first) = rx.recv() {
                let mut paths: Vec<String> = Vec::new();
                let mut seen = HashSet::new();
                let mut lost = None;
                let mut take = |ev: notify::Result<notify::Event>| match ev {
                    Ok(ev) => for p in &ev.paths {
                        if let Some(r) = relative(p) {
                            if !ignored(&r, &ignore_dirs) && seen.insert(r.clone()) { paths.push(r); }
                        }
                    },
                    Err(e) => lost = Some(e.to_string()),
                };
                take(first);
                let until = Instant::now() + batch;
                loop {
                    let left = until.saturating_duration_since(Instant::now());
                    match rx.recv_timeout(left) {
                        Ok(ev) => take(ev),
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
                if !paths.is_empty() { out(&json!({ "event": "changed", "watch": n, "paths": paths }).to_string()); }
                if let Some(error) = lost {
                    out(&json!({ "event": "lost", "watch": n, "error": error }).to_string());
                    return;
                }
            }
        });
        self.live.lock().unwrap_or_else(|e| e.into_inner()).insert(n, watcher);
        Ok(n)
    }

    /// Stops a watch. False if there was none by that number.
    pub fn stop(&self, n: u64) -> bool {
        self.live.lock().unwrap_or_else(|e| e.into_inner()).remove(&n).is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;
    use std::fs;

    #[test]
    fn ignored_matches_any_part() {
        let dirs: HashSet<String> = ["node_modules".to_string(), "target".to_string()].into();
        assert!(ignored("node_modules/x/y.js", &dirs));
        assert!(ignored("a/target", &dirs));
        assert!(!ignored("src/targets.rs", &dirs));
    }

    #[test]
    fn reports_changes_in_batches_without_ignored_dirs() {
        let d = TempDir::new();
        d.dir("node_modules");
        d.dir("src");
        let lines = Arc::new(Mutex::new(Vec::<String>::new()));
        let l2 = lines.clone();
        let sink: Sink = Arc::new(move |s: &str| l2.lock().unwrap().push(s.to_string()));
        let w = Watches::default();
        let n = w.start(d.path().to_path_buf(), ["node_modules".to_string()].into(), 100, sink).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        fs::write(d.path().join("node_modules/x.js"), "x").unwrap();
        fs::write(d.path().join("src/a.ts"), "a").unwrap();
        fs::write(d.path().join("src/a.ts"), "b").unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        let mut got: Vec<String> = Vec::new();
        while Instant::now() < deadline && !got.iter().any(|p| p == "src/a.ts") {
            std::thread::sleep(Duration::from_millis(50));
            for l in lines.lock().unwrap().drain(..) {
                let v: serde_json::Value = serde_json::from_str(&l).unwrap();
                assert_eq!(v["event"], "changed");
                assert_eq!(v["watch"], n);
                got.extend(v["paths"].as_array().unwrap().iter().map(|p| p.as_str().unwrap().to_string()));
            }
        }
        assert!(got.iter().any(|p| p == "src/a.ts"), "{got:?}");
        assert!(!got.iter().any(|p| p.starts_with("node_modules")), "{got:?}");
        assert!(w.stop(n));
        assert!(!w.stop(n));
    }
}
