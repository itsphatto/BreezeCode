//! The project-wide file walk and text search behind the window's file list and Find in Files.
//! Both mirror what main.ts did in JS (listFiles, readSearchable, searchText), result for result:
//! the same files in the same order, the same skipped files, the same hit fields.

use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use memchr::memmem;
use serde::Serialize;

use crate::jsregex::JsRegex;

/// A file larger than this is not searched (readSearchable's 1 MB).
pub const SEARCH_MAX_BYTES: u64 = 1024 * 1024;
/// A NUL byte in this many leading bytes marks a file as binary.
pub const BINARY_SNIFF: usize = 8000;
/// A hit's `text` is its line cut to this many UTF-16 units.
pub const HIT_TEXT_UNITS: usize = 300;

/// One file the walk found: where it is, and its path from the walk's root with `/` separators.
pub struct Found { pub abs: PathBuf, pub rel: String }

#[derive(Debug, PartialEq, Serialize)]
pub struct GrepHit { pub path: String, pub line: usize, pub col: usize, pub text: String }

enum Kind { File, Dir, Other }

/// What a directory entry is, without following links. A link (symlink, junction, any reparse point
/// on Windows) is neither file nor folder, as with Node's `readdir(..., { withFileTypes: true })`.
fn kind(entry: &std::fs::DirEntry) -> Kind {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const REPARSE_POINT: u32 = 0x400;
        const DIRECTORY: u32 = 0x10;
        // On Windows an entry's metadata comes with the directory listing, without another disk access.
        let Ok(m) = entry.metadata() else { return Kind::Other };
        let a = m.file_attributes();
        if a & REPARSE_POINT != 0 { Kind::Other } else if a & DIRECTORY != 0 { Kind::Dir } else { Kind::File }
    }
    #[cfg(not(windows))]
    {
        match entry.file_type() {
            Ok(t) if t.is_file() => Kind::File,
            Ok(t) if t.is_dir() => Kind::Dir,
            _ => Kind::Other,
        }
    }
}

/// Every file under `root`, skipping folders named in `ignore`, at most `max`. A folder's own files
/// come first, then each sub-folder's in listing order (Node's order: as the disk lists them on
/// Windows, by byte order elsewhere). An unreadable folder is skipped. Once `max` files are found
/// no more folders are read.
pub fn walk(root: &Path, ignore: &HashSet<String>, max: usize) -> Vec<Found> {
    let mut out = Vec::new();
    walk_into(root, "", ignore, max, &mut out);
    out.truncate(max);
    out
}

fn walk_into(dir: &Path, prefix: &str, ignore: &HashSet<String>, max: usize, out: &mut Vec<Found>) {
    if out.len() >= max { return; }
    let Ok(read) = std::fs::read_dir(dir) else { return };
    let entries: Vec<(OsString, Kind)> = read.filter_map(Result::ok).map(|e| (e.file_name(), kind(&e))).collect();
    #[cfg(not(windows))]
    let entries = { let mut e = entries; e.sort_by(|a, b| a.0.cmp(&b.0)); e };
    let rel = |name: &str| if prefix.is_empty() { name.to_string() } else { format!("{prefix}/{name}") };
    for (name, k) in &entries {
        if matches!(k, Kind::File) {
            out.push(Found { abs: dir.join(name), rel: rel(&name.to_string_lossy()) });
        }
    }
    for (name, k) in &entries {
        if out.len() >= max { return; }
        let lossy = name.to_string_lossy();
        if matches!(k, Kind::Dir) && !ignore.contains(lossy.as_ref()) {
            walk_into(&dir.join(name), &rel(&lossy), ignore, max, out);
        }
    }
}

/// The files named by `rels` (paths from `root`, `/` or `\` separated), in that order, for a search over a list the
/// caller already walked and filtered.
pub fn listed(root: &Path, rels: Vec<String>) -> Vec<Found> {
    rels.into_iter().map(|rel| Found { abs: root.join(&rel), rel }).collect()
}

/// A file's text if it is at most SEARCH_MAX_BYTES and has no NUL in its first BINARY_SNIFF bytes,
/// else None. Invalid UTF-8 becomes U+FFFD, as Node's `buf.toString('utf8')` does.
pub fn read_searchable(abs: &Path) -> Option<String> {
    let meta = std::fs::metadata(abs).ok()?;
    if meta.len() > SEARCH_MAX_BYTES { return None; }
    let bytes = std::fs::read(abs).ok()?;
    if memchr::memchr(0, &bytes[..bytes.len().min(BINARY_SNIFF)]).is_some() { return None; }
    Some(match String::from_utf8(bytes) {
        Ok(s) => s,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    })
}

/// The texts of files searched lately. Find in Files runs again on each pause in typing, and opening every file of the
/// project again was most of each run. A kept text stands while its file has the same size and time of change.
#[derive(Default)]
struct Kept { files: HashMap<PathBuf, KeptFile>, bytes: usize, used: Option<Instant> }
struct KeptFile { len: u64, modified: SystemTime, text: Option<Arc<str>> }
static KEPT: Mutex<Option<Kept>> = Mutex::new(None);
/// No more text than this is kept; files past it are read each time.
const KEPT_MAX_BYTES: usize = 128 * 1024 * 1024;
/// The texts are let go this long after the last search.
const KEPT_FOR: Duration = Duration::from_secs(120);
/// A file changed this recently is read again next time: some disks date changes to 2 s, so another could look the same.
const SETTLED: Duration = Duration::from_secs(3);

/// `read_searchable`, from the kept texts when the file hasn't changed.
fn searchable(abs: &Path) -> Option<Arc<str>> {
    let meta = std::fs::metadata(abs).ok()?;
    let (len, Ok(modified)) = (meta.len(), meta.modified()) else { return read_searchable(abs).map(Arc::from) };
    if let Some(k) = KEPT.lock().ok()?.as_ref().and_then(|k| k.files.get(abs)) {
        if k.len == len && k.modified == modified { return k.text.clone(); }
    }
    let text: Option<Arc<str>> = read_searchable(abs).map(Arc::from);
    if modified.elapsed().is_ok_and(|age| age > SETTLED) {
        if let Some(kept) = KEPT.lock().ok()?.as_mut() {
            let size = |f: &KeptFile| f.text.as_ref().map_or(0, |t| t.len());
            let now = KeptFile { len, modified, text: text.clone() };
            if kept.bytes + size(&now) <= KEPT_MAX_BYTES {
                kept.bytes += size(&now);
                if let Some(old) = kept.files.insert(abs.to_path_buf(), now) { kept.bytes -= size(&old); }
            }
        }
    }
    text
}

/// Called as a search starts: keeps texts from here on, and lets them go once KEPT_FOR passes without another search.
fn keep_texts() {
    let Ok(mut kept) = KEPT.lock() else { return };
    let first = kept.is_none();
    kept.get_or_insert_with(Kept::default).used = Some(Instant::now());
    if first {
        std::thread::spawn(|| loop {
            std::thread::sleep(KEPT_FOR / 4);
            let Ok(mut kept) = KEPT.lock() else { return };
            if kept.as_ref().and_then(|k| k.used).is_none_or(|u| u.elapsed() > KEPT_FOR) { *kept = None; return; }
        });
    }
}

/// The start of `line`, cut to HIT_TEXT_UNITS UTF-16 units. A character that would straddle the cut is left out.
fn hit_text(line: &str) -> String {
    let mut units = 0;
    for (i, c) in line.char_indices() {
        units += c.len_utf16();
        if units > HIT_TEXT_UNITS { return line[..i].to_string(); }
    }
    line.to_string()
}

fn utf16_len(s: &str) -> usize { s.encode_utf16().count() }

/// Finds the query in one line. `col` is in UTF-16 units of the line the search looked at (the
/// lowercased line without match case), like JS's `indexOf`.
pub struct LineFinder { needle: String, finder: memmem::Finder<'static>, match_case: bool }

impl LineFinder {
    fn new(query: &str, match_case: bool) -> LineFinder {
        // String.prototype.toLowerCase and str::to_lowercase both use the full Unicode mapping, final sigma included.
        let needle = if match_case { query.to_string() } else { query.to_lowercase() };
        let finder = memmem::Finder::new(needle.as_bytes()).into_owned();
        LineFinder { needle, finder, match_case }
    }

    /// Whether `text` can hold a hit at all (a cheap whole-file check before going line by line).
    fn may_match(&self, text: &str) -> bool {
        !self.match_case || self.finder.find(text.as_bytes()).is_some()
    }

    fn find(&self, line: &str, buf: &mut Vec<u8>) -> Option<usize> {
        if self.match_case {
            return self.finder.find(line.as_bytes()).map(|at| utf16_len(&line[..at]));
        }
        if line.is_ascii() {
            if !self.needle.is_ascii() { return None; }
            buf.clear();
            buf.extend(line.bytes().map(|b| b.to_ascii_lowercase()));
            return self.finder.find(buf); // ASCII: a byte offset is a UTF-16 offset
        }
        let lower = line.to_lowercase();
        self.finder.find(lower.as_bytes()).map(|at| utf16_len(&lower[..at]))
    }
}

/// What a search looks for in each line: plain text (Find in Files, and search_files without regex), or a JavaScript
/// regex (search_files with regex). `find` gives the column of the first match in UTF-16 units, as JS does.
pub enum Matcher { Text(LineFinder), Regex(JsRegex) }

impl Matcher {
    /// Plain text, case-folded unless `match_case`.
    pub fn text(query: &str, match_case: bool) -> Matcher { Matcher::Text(LineFinder::new(query, match_case)) }
    /// A JavaScript regex (`new RegExp(pattern, match_case ? '' : 'i')`), or None when it can't be run here the JS way.
    pub fn regex(pattern: &str, match_case: bool) -> Option<Matcher> { JsRegex::new(pattern, match_case).map(Matcher::Regex) }

    fn may_match(&self, text: &str) -> bool {
        match self { Matcher::Text(f) => f.may_match(text), Matcher::Regex(_) => true }
    }

    fn find(&self, line: &str, buf: &mut Vec<u8>) -> Option<usize> {
        match self { Matcher::Text(f) => f.find(line, buf), Matcher::Regex(r) => r.find(line) }
    }
}

/// The hits in one file's text, at most `limit`. Lines split at `\n` with one `\r` before it dropped
/// (JS's `split(/\r?\n/)`); `line` counts from 0.
fn grep_text(text: &str, rel: &str, f: &Matcher, limit: usize) -> Vec<GrepHit> {
    let mut hits = Vec::new();
    if limit == 0 || !f.may_match(text) { return hits; }
    let mut buf = Vec::new();
    for (i, raw) in text.split('\n').enumerate() {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if let Some(col) = f.find(line, &mut buf) {
            hits.push(GrepHit { path: rel.to_string(), line: i, col, text: hit_text(line) });
            if hits.len() >= limit { break; }
        }
    }
    hits
}

/// Searches `files` in order for `query`, case-folded unless `match_case`, and returns the first
/// `limit` hits in file order, then line order. An empty query finds nothing. Files are read on
/// several threads, and no more are read once there are enough hits.
pub fn grep(files: &[Found], query: &str, match_case: bool, limit: usize) -> Vec<GrepHit> {
    if query.is_empty() { return Vec::new(); }
    grep_with(files, &Matcher::text(query, match_case), limit)
}

/// Searches `files` in order with `f`, as `grep` does.
pub fn grep_with(files: &[Found], f: &Matcher, limit: usize) -> Vec<GrepHit> {
    if limit == 0 { return Vec::new(); }
    keep_texts();
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).clamp(1, 16).min(files.len());
    let (next, found) = (AtomicUsize::new(0), AtomicUsize::new(0));
    let mut by_file: Vec<(usize, Vec<GrepHit>)> = std::thread::scope(|s| {
        let workers: Vec<_> = (0..threads).map(|_| s.spawn(|| {
            let mut mine = Vec::new();
            // Files are taken in order, so once the ones taken hold `limit` hits no later file can be among the first.
            while found.load(Ordering::Relaxed) < limit {
                let k = next.fetch_add(1, Ordering::Relaxed);
                let Some(file) = files.get(k) else { break };
                let Some(text) = searchable(&file.abs) else { continue };
                let hits = grep_text(&text, &file.rel, f, limit);
                if !hits.is_empty() {
                    found.fetch_add(hits.len(), Ordering::Relaxed);
                    mine.push((k, hits));
                }
            }
            mine
        })).collect();
        workers.into_iter().flat_map(|w| w.join().unwrap_or_default()).collect()
    });
    by_file.sort_unstable_by_key(|(k, _)| *k);
    by_file.into_iter().flat_map(|(_, hits)| hits).take(limit).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;

    fn ignore() -> HashSet<String> { ["node_modules", ".git", "target"].iter().map(|s| s.to_string()).collect() }
    fn rels(found: &[Found]) -> Vec<String> { found.iter().map(|f| f.rel.clone()).collect() }

    #[test] fn walk_lists_files_before_subfolders_and_skips_ignored_folders() {
        let t = TempDir::new();
        t.dir("a/deep"); t.dir("node_modules/x"); t.dir(".git"); t.dir("b");
        t.file("z.txt", b""); t.file("a/one.txt", b""); t.file("a/deep/two.txt", b"");
        t.file("node_modules/x/no.js", b""); t.file(".git/HEAD", b""); t.file("b/three.txt", b"");
        let mut got = rels(&walk(t.path(), &ignore(), 100));
        assert_eq!(got.first().map(String::as_str), Some("z.txt"));   // the root's own files come first
        let pos = |p: &str| got.iter().position(|r| r == p).unwrap();
        assert!(pos("a/one.txt") < pos("a/deep/two.txt"));
        got.sort();
        assert_eq!(got, ["a/deep/two.txt", "a/one.txt", "b/three.txt", "z.txt"]);
    }
    #[test] fn walk_stops_at_the_cap_and_survives_a_missing_root() {
        let t = TempDir::new();
        t.dir("d");
        for i in 0..5 { t.file(&format!("f{i}.txt"), b""); t.file(&format!("d/g{i}.txt"), b""); }
        assert_eq!(walk(t.path(), &ignore(), 3).len(), 3);
        assert_eq!(walk(t.path(), &ignore(), 7).len(), 7);
        assert_eq!(walk(t.path(), &ignore(), 100).len(), 10);
        assert!(walk(&t.path().join("missing"), &ignore(), 100).is_empty());
    }
    #[test] fn grep_finds_hits_with_js_columns_and_case_handling() {
        let t = TempDir::new();
        t.file("a.txt", "x Foo\r\n😀foo\nnone\nÉFOO".as_bytes());
        let files = walk(t.path(), &ignore(), 100);
        let h = grep(&files, "foo", false, 500);
        assert_eq!(h, vec![
            GrepHit { path: "a.txt".into(), line: 0, col: 2, text: "x Foo".into() },
            GrepHit { path: "a.txt".into(), line: 1, col: 2, text: "😀foo".into() },   // the emoji is two UTF-16 units
            GrepHit { path: "a.txt".into(), line: 3, col: 1, text: "ÉFOO".into() },
        ]);
        let h = grep(&files, "foo", true, 500);
        assert_eq!(h.iter().map(|h| (h.line, h.col)).collect::<Vec<_>>(), [(1, 2)]);
        assert!(grep(&files, "", false, 500).is_empty());
        assert!(grep(&files, "zzz", false, 500).is_empty());
    }
    #[test] fn grep_skips_binary_and_oversize_files_and_respects_the_limit() {
        let t = TempDir::new();
        t.file("bin.dat", b"hit\0hit");
        let mut big = vec![b'a'; SEARCH_MAX_BYTES as usize + 1]; big[..3].copy_from_slice(b"hit");
        t.file("big.txt", &big);
        let mut late_nul = b"hit\n".to_vec(); late_nul.extend(vec![b' '; BINARY_SNIFF]); late_nul.push(0);
        t.file("late.txt", &late_nul);   // a NUL past the sniffed bytes is still text
        t.file("many.txt", "hit\n".repeat(10).as_bytes());
        let files = walk(t.path(), &ignore(), 100);
        let all = grep(&files, "hit", true, 500);
        let mut paths: Vec<&str> = all.iter().map(|h| h.path.as_str()).collect();
        paths.dedup(); paths.sort();
        assert_eq!(paths, ["late.txt", "many.txt"]);
        assert_eq!(all.len(), 11);
        assert_eq!(grep(&files, "hit", true, 4).len(), 4);
    }
    #[test] fn grep_with_runs_js_regexes_over_a_given_list() {
        let t = TempDir::new();
        t.dir("src");
        t.file("src/a.ts", "let x = 1;\nfunction  go() {}\r\nconst Fn = function(){}".as_bytes());
        t.file("src/b.ts", "😀 function f".as_bytes());
        t.file("skip.ts", b"function no");
        let files = listed(t.path(), vec!["src/b.ts".into(), "src/a.ts".into()]);   // searched in the order given
        let re = Matcher::regex(r"function\s*\w*", false).unwrap();
        let h = grep_with(&files, &re, 500);
        assert_eq!(h.iter().map(|h| (h.path.as_str(), h.line, h.col)).collect::<Vec<_>>(),
                   [("src/b.ts", 0, 3), ("src/a.ts", 1, 0), ("src/a.ts", 2, 11)]);
        assert_eq!(h[1].text, "function  go() {}");
        assert_eq!(grep_with(&files, &Matcher::regex("FUNCTION", true).unwrap(), 500).len(), 0);
        assert_eq!(grep_with(&files, &re, 2).len(), 2);
        assert_eq!(grep_with(&files, &Matcher::text("CONST fn", false), 500).iter().map(|h| (h.line, h.col)).collect::<Vec<_>>(), [(2, 0)]);
        assert!(Matcher::regex(r"(?=x)", false).is_none());
        assert!(grep_with(&listed(t.path(), vec!["missing.ts".into()]), &re, 500).is_empty());
    }
    #[test] fn a_kept_text_is_read_again_once_its_file_changes() {
        let t = TempDir::new();
        let f = t.path().join("a.txt");
        let write = |text: &str, age: u64| {
            std::fs::write(&f, text).unwrap();
            std::fs::File::options().write(true).open(&f).unwrap().set_modified(SystemTime::now() - Duration::from_secs(age)).unwrap();
        };
        write("needle one", 100);
        let files = walk(t.path(), &ignore(), 100);
        let hits = |q: &str| grep(&files, q, true, 500).len();
        assert_eq!((hits("needle"), hits("needle")), (1, 1));
        assert!(KEPT.lock().unwrap().as_ref().unwrap().files.contains_key(&files[0].abs));
        write("noodle one", 50);   // the same length, another time
        assert_eq!((hits("needle"), hits("noodle")), (0, 1));
        write("noodle one two", 50);   // the same time, another length
        assert_eq!(hits("two"), 1);
        write("just now..", 0);
        assert_eq!(hits("just"), 1);
        std::fs::remove_file(&f).unwrap();
        assert_eq!(hits("noodle"), 0);
    }
    #[test] fn the_first_hits_in_file_order_whatever_the_threads_do() {
        let t = TempDir::new();
        for i in 0..200 { t.file(&format!("f{i:03}.txt"), "x hit\nhit\n".repeat(1 + i % 3).as_bytes()); }
        let files = walk(t.path(), &ignore(), 1000);
        let all = grep(&files, "hit", true, 100_000);
        for limit in [1, 2, 7, 50, 399] { assert_eq!(grep(&files, "hit", true, limit), all[..limit]); }
    }
    #[test] fn grep_cuts_long_lines_to_300_units() {
        let t = TempDir::new();
        t.file("long.txt", format!("{}needle", "a".repeat(400)).as_bytes());
        t.file("pair.txt", format!("{}😀needle", "b".repeat(299)).as_bytes());
        let files = walk(t.path(), &ignore(), 100);
        let mut h = grep(&files, "needle", true, 500);
        h.sort_by(|a, b| a.path.cmp(&b.path));
        assert_eq!((h[0].col, h[0].text.len()), (400, 300));
        assert_eq!((h[1].col, h[1].text.len()), (301, 299));   // the pair that straddles the cut is left out
    }
}
