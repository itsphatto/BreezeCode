//! The Breeze document engine: reads one JSON request per line on stdin and answers each with one
//! JSON line on stdout. stdout carries replies and watch events (lines with `event` and no `id`), nothing
//! else. Exits 0 when stdin closes.

use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use breeze_engine::proto::Engine;

/// The folder given after `--journal-dir`, created if it does not exist. Without a usable
/// folder the engine runs with no crash journal.
fn journal_dir() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--journal-dir" {
            let dir = PathBuf::from(args.next()?);
            return match std::fs::create_dir_all(&dir) {
                Ok(()) => Some(dir),
                Err(e) => { let _ = writeln!(io::stderr(), "breeze-engine: no crash journal, {}: {e}", dir.display()); None }
            };
        }
    }
    None
}

fn main() {
    // A panic inside a request is caught and answered by the engine. The hook only keeps the
    // message off stdout (stderr is fine), where it would corrupt the reply stream.
    std::panic::set_hook(Box::new(|info| { let _ = writeln!(io::stderr(), "breeze-engine: {info}"); }));

    // Replies and watch events (written by the watches' own threads) share stdout, one whole line at a time.
    let out = Arc::new(Mutex::new(io::stdout()));
    let line_out = Arc::clone(&out);
    let write_line = move |s: &str| -> bool {
        let mut o = line_out.lock().unwrap_or_else(|e| e.into_inner());
        o.write_all(s.as_bytes()).and_then(|_| o.write_all(b"\n")).and_then(|_| o.flush()).is_ok()
    };
    let write_line = Arc::new(write_line);
    let events = Arc::clone(&write_line);
    let mut engine = Engine::new(journal_dir()).with_events(Arc::new(move |s: &str| { events(s); }));
    let mut input = io::stdin().lock();
    let mut line = Vec::new();
    loop {
        line.clear();
        match input.read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        if !write_line(&engine.handle_bytes(&line)) { break; }   // the other end is gone
    }
}
