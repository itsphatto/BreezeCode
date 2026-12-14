//! Agent session logs (Claude's and Codex's .jsonl): the lines that hold every one of some markers. They grow to tens
//! of MB, so they are read here, off Electron's main process; main.ts parses the few lines that come back.

use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::Path;

use memchr::memmem::Finder;

fn finders(has: &[String]) -> Vec<Finder<'_>> { has.iter().map(|h| Finder::new(h.as_bytes())).collect() }

fn holds(line: &[u8], has: &[Finder]) -> bool { has.iter().all(|f| f.find(line).is_some()) }

/// A line as text, without the `\r` of a CRLF ending. Bytes that aren't UTF-8 become U+FFFD, as in Node.
fn text(line: &[u8]) -> String { String::from_utf8_lossy(line.strip_suffix(b"\r").unwrap_or(line)).into_owned() }

fn io_err(e: std::io::Error) -> String { format!("The log couldn't be read: {e}") }

/// Every line holding all of `has`, in file order. The file is streamed, never held whole.
pub fn all(path: &Path, has: &[String]) -> Result<Vec<String>, String> {
    let has = finders(has);
    let mut r = BufReader::with_capacity(1 << 20, File::open(path).map_err(io_err)?);
    let (mut out, mut line) = (Vec::new(), Vec::new());
    loop {
        line.clear();
        if r.read_until(b'\n', &mut line).map_err(io_err)? == 0 { return Ok(out); }
        let l = line.strip_suffix(b"\n").unwrap_or(&line);
        if holds(l, &has) { out.push(text(l)); }
    }
}

/// The last line holding all of `has`. Logs grow at the end, so only the end is read: 256 KB, then 2 MB, 16 MB...
pub fn last(path: &Path, has: &[String]) -> Result<Option<String>, String> {
    let has = finders(has);
    let mut f = File::open(path).map_err(io_err)?;
    let size = f.metadata().map_err(io_err)?.len();
    let mut want = 256 * 1024u64;
    loop {
        let len = want.min(size);
        f.seek(SeekFrom::Start(size - len)).map_err(io_err)?;
        let mut buf = vec![0; usize::try_from(len).map_err(|_| "The log is too big".to_string())?];
        f.read_exact(&mut buf).map_err(io_err)?;
        let mut lines = buf.split(|&b| b == b'\n');
        if len < size { lines.next(); } // starts mid-line
        if let Some(l) = lines.rev().find(|l| holds(l, &has)) { return Ok(Some(text(l))); }
        if len == size { return Ok(None); }
        want = want.saturating_mul(8);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;

    fn has(v: &[&str]) -> Vec<String> { v.iter().map(|s| s.to_string()).collect() }

    #[test]
    fn all_keeps_file_order_and_needs_every_marker() {
        let t = TempDir::new();
        let p = t.file("a.jsonl", b"{\"compacted\":1,\"x\":1}\r\n{\"other\":2}\n{\"compacted\":3}\n{\"compacted\":4,\"x\":2}");
        assert_eq!(all(&p, &has(&["compacted", "x"])).unwrap(), vec!["{\"compacted\":1,\"x\":1}", "{\"compacted\":4,\"x\":2}"]);
        assert!(all(&p, &has(&["nothing"])).unwrap().is_empty());
    }

    #[test]
    fn last_reads_further_back_when_the_tail_has_no_match() {
        let t = TempDir::new();
        let filler = format!("{}\n", "x".repeat(1000)).repeat(400); // 400 KB: past the first 256 KB read
        let p = t.file("b.jsonl", format!("{{\"isCompactSummary\":1}}\n{filler}{{\"other\":2}}\n").as_bytes());
        assert_eq!(last(&p, &has(&["isCompactSummary"])).unwrap().as_deref(), Some("{\"isCompactSummary\":1}"));
        let p = t.file("c.jsonl", format!("{{\"isCompactSummary\":1}}\n{filler}{{\"isCompactSummary\":3}}\n").as_bytes());
        assert_eq!(last(&p, &has(&["isCompactSummary"])).unwrap().as_deref(), Some("{\"isCompactSummary\":3}"));
        assert_eq!(last(&t.file("d.jsonl", b""), &has(&["isCompactSummary"])).unwrap(), None);
    }
}
