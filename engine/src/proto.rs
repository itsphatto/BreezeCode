//! The JSON-lines protocol: one request line in, one reply line out.

use std::collections::{HashMap, HashSet};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::doc::{Doc, EditKind, Pos};
use crate::journal::{Entry, Journal};

const BAD_REQUEST: &str = "Bad request";
const NOT_OPEN: &str = "That file isn't open";
const INTERNAL: &str = "The engine hit an internal error";
/// A regex with no exact Rust equivalent (lookaround, backreferences, ...): the caller runs it in JS instead.
const UNSUPPORTED_REGEX: &str = "The engine can't run that regex";
/// A lexer the page never defined in this engine process (or one that failed): the page sends `hlDefine` again.
const UNKNOWN_LEXER: &str = "Unknown lexer";

/// The extra fields of one reply, after `id` and `ok`.
type Fields = Map<String, Value>;
type Open = (Doc, Option<Journal>);

/// The open documents and everything needed to answer requests about them.
pub struct Engine {
    docs: HashMap<u32, Open>,
    next_id: u32,
    journal_dir: Option<PathBuf>,
    /// Where watch events go (main.rs: stdout, shared with the replies). Without one, `watch` is refused.
    events: Option<crate::watch::Sink>,
    watches: crate::watch::Watches,
    /// The page's syntax lexers, and each document's tokens from the last `tokens` request.
    lexers: crate::hl::Lexers,
    hl: HashMap<u32, Option<crate::hl::DocHl>>,
}

/// A number from the page, clamped to what this machine can index.
fn clamp(n: u64) -> usize { usize::try_from(n).unwrap_or(usize::MAX) }

#[derive(Deserialize)]
struct WirePos { line: u64, col: u64 }

impl WirePos {
    fn pos(&self) -> Pos { Pos { line: clamp(self.line), col: clamp(self.col) } }
}

#[derive(Deserialize)] struct OpenArgs { path: PathBuf }
#[derive(Deserialize)] struct DocArgs { doc: u64 }
#[derive(Deserialize)] struct LinesArgs { doc: u64, first: u64, count: u64 }
#[derive(Deserialize)] struct EditArgs { doc: u64, start: WirePos, end: WirePos, text: String, kind: EditKind }
#[derive(Deserialize)] struct TextArgs { doc: u64, start: WirePos, end: WirePos }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct FindArgs { doc: u64, query: String, match_case: bool, from: WirePos, backward: bool }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct CountArgs { doc: u64, query: String, match_case: bool }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct FindAllArgs { doc: u64, query: String, match_case: bool, limit: u64 }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct ReplaceAllArgs { doc: u64, query: String, match_case: bool, with: String }
#[derive(Deserialize)] struct LintArgs { doc: u64, kind: String }
#[derive(Deserialize)] struct LexerArgs { source: String, flags: String, incremental: bool }
#[derive(Deserialize)] struct HlDefineArgs { lexers: HashMap<String, LexerArgs> }
#[derive(Deserialize)] struct TokensArgs { doc: u64, lexer: String, first: u64, count: u64, #[serde(default)] exact: bool }
/// `ignore`: folder names the walk does not enter. `max`: how many files it lists at most.
#[derive(Deserialize)] struct WalkArgs { root: PathBuf, ignore: Vec<String>, max: u64 }
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct GrepArgs { root: PathBuf, ignore: Vec<String>, max_files: u64, query: String, match_case: bool, #[serde(default)] regex: bool, limit: u64 }
/// `files`: the paths from `root` to search, in that order, instead of a walk.
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct GrepFilesArgs { root: PathBuf, files: Vec<String>, query: String, match_case: bool, #[serde(default)] regex: bool, limit: u64 }

/// What a grep looks for: `query` as plain text, or as a JavaScript regex when `regex`.
fn matcher(query: &str, match_case: bool, regex: bool) -> Result<crate::project::Matcher, String> {
    use crate::project::Matcher;
    if !regex { return Ok(Matcher::text(query, match_case)); }
    Matcher::regex(query, match_case).ok_or_else(|| UNSUPPORTED_REGEX.to_string())
}

/// `ignore`: folder names whose changes aren't reported. `batchMs`: how long changes are gathered into one event.
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct WatchArgs { root: PathBuf, ignore: Vec<String>, #[serde(default = "watch_batch")] batch_ms: u64 }
fn watch_batch() -> u64 { 20 }
#[derive(Deserialize)] struct UnwatchArgs { watch: u64 }
/// An agent's session log: the lines holding every one of `has`, or only the last such line when `last`.
#[derive(Deserialize)] struct LogLinesArgs { path: PathBuf, has: Vec<String>, #[serde(default)] last: bool }
/// `fileIds`: each file node's text, lower case, and its id. `maxPerNode`: null for no limit.
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct LinksArgs { mems: Vec<crate::links::Mem>, file_ids: Vec<(String, String)>, max_per_node: Option<usize>, min_jaccard: f64 }
/// A second brain to save (brain.rs): its memories as secondbrain.ts keeps them (written as they come), each memory's
/// words and files as for `links`, the links agents made, and how far Summarize read each chat. `dir`: its .breezecode.
#[derive(Deserialize)] #[serde(rename_all = "camelCase")]
struct BrainSaveArgs {
    dir: PathBuf, nodes: Vec<Value>, mems: Vec<crate::links::Mem>, file_ids: Vec<(String, String)>,
    edges: Vec<(String, String)>, read: Value, max_per_node: Option<usize>, min_jaccard: f64,
}

/// Reads the arguments of a request. Anything missing or of the wrong type is a bad request.
fn args<T: DeserializeOwned>(req: &Value) -> Result<T, String> {
    T::deserialize(req).map_err(|_| BAD_REQUEST.to_string())
}

/// `{ "id", "ok", ...fields }` or `{ "id", "ok": false, "error" }`, in that key order.
fn reply(id: Value, result: Result<Fields, String>) -> String {
    let mut out = Map::new();
    out.insert("id".into(), id);
    match result {
        Ok(fields) => { out.insert("ok".into(), Value::Bool(true)); out.extend(fields); }
        Err(error) => { out.insert("ok".into(), Value::Bool(false)); out.insert("error".into(), Value::String(error)); }
    }
    serde_json::to_string(&Value::Object(out)).unwrap_or_else(|_| format!(r#"{{"id":null,"ok":false,"error":"{INTERNAL}"}}"#))
}

fn fields(v: Value) -> Fields {
    match v { Value::Object(m) => m, _ => Map::new() }
}

fn caret(p: Pos) -> Value { json!({ "line": p.line, "col": p.col }) }

/// Adds the facts every document reply carries: `rev`, `lines`, `dirty`.
fn with_state(doc: &Doc, mut f: Fields) -> Fields {
    f.insert("rev".into(), json!(doc.rev()));
    f.insert("lines".into(), json!(doc.line_count()));
    f.insert("dirty".into(), json!(doc.dirty()));
    f
}

/// The reply of `open` and `reload`, without the doc id.
fn open_fields(doc: &Doc, recovered: bool) -> Fields {
    fields(json!({ "bytes": doc.bytes(), "eol": doc.eol(), "readOnly": doc.read_only(), "recovered": recovered }))
}

impl Engine {
    pub fn new(journal_dir: Option<PathBuf>) -> Engine {
        Engine { docs: HashMap::new(), next_id: 1, journal_dir, events: None, watches: crate::watch::Watches::default(), lexers: crate::hl::Lexers::new(), hl: HashMap::new() }
    }

    /// The same engine, sending watch events to `sink`.
    pub fn with_events(mut self, sink: crate::watch::Sink) -> Engine { self.events = Some(sink); self }

    /// A request that arrived as raw bytes: one that is not UTF-8 is a bad request.
    pub fn handle_bytes(&mut self, line: &[u8]) -> String {
        match std::str::from_utf8(line) {
            Ok(s) => self.handle(s),
            Err(_) => reply(Value::Null, Err(BAD_REQUEST.to_string())),
        }
    }

    /// One request line in, one reply line out (no trailing newline). Never panics.
    pub fn handle(&mut self, line: &str) -> String {
        let req: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(_) => return reply(Value::Null, Err(BAD_REQUEST.to_string())),
        };
        let id = req.get("id").cloned().unwrap_or(Value::Null);
        match catch_unwind(AssertUnwindSafe(|| self.dispatch(&req))) {
            Ok(result) => reply(id, result),
            Err(_) => {
                // A panic may have left the document the request named half-edited. The engine
                // goes on serving, but that document is dropped: the page sees "isn't open" and
                // can open it again (its journal file stays on disk and is replayed then).
                if let Some(doc) = req.get("doc").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()) {
                    self.docs.remove(&doc);
                }
                reply(id, Err(INTERNAL.to_string()))
            }
        }
    }

    fn dispatch(&mut self, req: &Value) -> Result<Fields, String> {
        let op = req.get("op").and_then(Value::as_str).ok_or_else(|| BAD_REQUEST.to_string())?;
        match op {
            "open" => { let a: OpenArgs = args(req)?; self.open(&a.path) }
            "reload" => { let a: DocArgs = args(req)?; self.reload(a.doc) }
            "close" => { let a: DocArgs = args(req)?; self.close(a.doc) }
            "lines" => {
                let a: LinesArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                let items = serde_json::to_value(doc.lines(clamp(a.first), clamp(a.count))).map_err(|_| INTERNAL.to_string())?;
                Ok(with_state(doc, fields(json!({ "items": items }))))
            }
            "edit" => {
                let a: EditArgs = args(req)?;
                let (doc, journal) = self.open_doc(a.doc)?;
                let (start, end) = (a.start.pos(), a.end.pos());
                let at = doc.edit(start, end, &a.text, a.kind)?;
                if let Some(j) = journal { j.append(&Entry::Edit { start, end, text: a.text, kind: a.kind }); }
                Ok(with_state(doc, fields(json!({ "caret": caret(at) }))))
            }
            "undo" | "redo" => {
                let a: DocArgs = args(req)?;
                let (doc, journal) = self.open_doc(a.doc)?;
                let undo = op == "undo";
                // Journaled as the replacement it performs: a replay has no undo history to consult.
                let replacement = if journal.is_some() { doc.next_undo_redo(undo) } else { None };
                let moved = if undo { doc.undo() } else { doc.redo() };
                let f = match moved {
                    Some(at) => {
                        if let (Some(j), Some(r)) = (journal, replacement) {
                            j.append(&if undo { Entry::Undone(r) } else { Entry::Redone(r) });
                        }
                        fields(json!({ "caret": caret(at) }))
                    }
                    None => fields(json!({ "none": true })),   // nothing happened, so nothing is journaled
                };
                Ok(with_state(doc, f))
            }
            "text" => {
                let a: TextArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                let text = doc.text(a.start.pos(), a.end.pos())?;
                Ok(with_state(doc, fields(json!({ "text": text }))))
            }
            "find" => {
                let a: FindArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                let hit = serde_json::to_value(doc.find(&a.query, a.match_case, a.from.pos(), a.backward)).map_err(|_| INTERNAL.to_string())?;
                Ok(with_state(doc, fields(json!({ "hit": hit }))))
            }
            "count" => {
                let a: CountArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                let (count, capped) = doc.count(&a.query, a.match_case);
                Ok(with_state(doc, fields(json!({ "count": count, "capped": capped }))))
            }
            "findAll" => {
                // Hits go as one flat [line, col, line, col, ...] list: a few numbers each, for up to 20,000 hits.
                let a: FindAllArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                let (hits, capped) = doc.find_all(&a.query, a.match_case, clamp(a.limit));
                let flat: Vec<usize> = hits.iter().flat_map(|p| [p.line, p.col]).collect();
                let len = a.query.encode_utf16().count();
                Ok(with_state(doc, fields(json!({ "hits": flat, "len": len, "capped": capped }))))
            }
            "replaceAll" => {
                // Every hit replaced as one undoable edit (search.rs), journaled as the replacement it made.
                let a: ReplaceAllArgs = args(req)?;
                let (doc, journal) = self.open_doc(a.doc)?;
                let (count, made) = doc.replace_all(&a.query, a.match_case, &a.with)?;
                if let (Some(j), Some(r)) = (journal, made) { j.append(&Entry::Replaced(r)); }
                Ok(with_state(doc, fields(json!({ "count": count }))))
            }
            "lint" => {
                // The quick structural checks, on the text as the page holds it. A text past LINT_MAX is skipped.
                let a: LintArgs = args(req)?;
                let kind = crate::lint::Kind::parse(&a.kind).ok_or_else(|| BAD_REQUEST.to_string())?;
                let (doc, _) = self.open_doc(a.doc)?;
                let f = match crate::lint::page_units(doc.rope()) {
                    Some(units) => json!({ "diags": crate::lint::lint(&units, kind) }),
                    None => json!({ "diags": [], "skipped": true }),
                };
                Ok(with_state(doc, fields(f)))
            }
            "hlDefine" => {
                let a: HlDefineArgs = args(req)?;
                let defs = a.lexers.into_iter()
                    .map(|(n, d)| (n, crate::hl::LexerDef { source: d.source, flags: d.flags, incremental: d.incremental }))
                    .collect();
                Ok(fields(json!({ "failed": self.lexers.define(defs) })))
            }
            "tokens" => {
                // The colour tokens covering lines first..first+count, re-lexed only around the edits since the last ask.
                let a: TokensArgs = args(req)?;
                if !self.lexers.has(&a.lexer) { return Err(UNKNOWN_LEXER.to_string()); }
                let id = u32::try_from(a.doc).ok().filter(|id| self.docs.contains_key(id)).ok_or_else(|| NOT_OPEN.to_string())?;
                let (doc, _) = &self.docs[&id];
                let f = match crate::lint::units_within(doc.rope(), crate::hl::HL_MAX) {
                    Some(units) => {
                        let cache = self.hl.entry(id).or_insert(None);
                        let (toks, units) = crate::hl::tokens(cache, &self.lexers, units, &a.lexer, a.exact);
                        let (starts, kinds) = crate::hl::window(toks, units, clamp(a.first), clamp(a.count));
                        let kinds: Vec<Option<&str>> = kinds.iter().map(|k| k.as_deref()).collect();
                        json!({ "starts": starts, "kinds": kinds })
                    }
                    None => json!({ "starts": [], "kinds": [], "skipped": true }),
                };
                Ok(with_state(doc, fields(f)))
            }
            "save" => {
                let a: DocArgs = args(req)?;
                let (doc, journal) = self.open_doc(a.doc)?;
                let bytes = doc.save()?;   // a failed save returns here and leaves the journal alone
                match (journal.as_mut(), doc.stamp()) {
                    (Some(j), Some(stamp)) => j.restart(stamp, doc.eol()),
                    (Some(j), None) => { j.delete(); *journal = None; }
                    (None, _) => {}
                }
                Ok(with_state(doc, fields(json!({ "bytes": bytes }))))
            }
            "changed" => {
                let a: DocArgs = args(req)?;
                let (doc, _) = self.open_doc(a.doc)?;
                Ok(with_state(doc, fields(json!({ "changed": doc.changed_on_disk() }))))
            }
            "walk" => {
                // The project's files, as paths from `root` with `/` separators. No document involved.
                let a: WalkArgs = args(req)?;
                let ignore: HashSet<String> = a.ignore.into_iter().collect();
                let files: Vec<String> = crate::project::walk(&a.root, &ignore, clamp(a.max)).into_iter().map(|f| f.rel).collect();
                Ok(fields(json!({ "files": files })))
            }
            "grep" => {
                // Find in Files over the same walk: `hits` is [{ path, line, col, text }] in file order, then line order.
                // `regex` (optional): the query is a JavaScript regex; an error when the engine can't run it the JS way.
                let a: GrepArgs = args(req)?;
                if a.query.is_empty() { return Ok(fields(json!({ "hits": [] }))); }
                let f = matcher(&a.query, a.match_case, a.regex)?;
                let ignore: HashSet<String> = a.ignore.into_iter().collect();
                let files = crate::project::walk(&a.root, &ignore, clamp(a.max_files));
                let hits = serde_json::to_value(crate::project::grep_with(&files, &f, clamp(a.limit))).map_err(|_| INTERNAL.to_string())?;
                Ok(fields(json!({ "hits": hits })))
            }
            "grepFiles" => {
                // grep over the files named (paths from `root`), in their order, with no walk: the agent's search_files
                // walks and filters first. The same `hits` as grep.
                let a: GrepFilesArgs = args(req)?;
                if a.query.is_empty() { return Ok(fields(json!({ "hits": [] }))); }
                let f = matcher(&a.query, a.match_case, a.regex)?;
                let files = crate::project::listed(&a.root, a.files);
                let hits = serde_json::to_value(crate::project::grep_with(&files, &f, clamp(a.limit))).map_err(|_| INTERNAL.to_string())?;
                Ok(fields(json!({ "hits": hits })))
            }
            "watch" => {
                // Starts watching a folder: changes come as event lines, {"event":"changed","watch":n,"paths":[...]}, and
                // {"event":"lost","watch":n,"error":"..."} once if the watch ends on its own.
                let a: WatchArgs = args(req)?;
                let sink = self.events.clone().ok_or_else(|| BAD_REQUEST.to_string())?;
                let n = self.watches.start(a.root, a.ignore.into_iter().collect(), a.batch_ms, sink)?;
                Ok(fields(json!({ "watch": n })))
            }
            "unwatch" => {
                let a: UnwatchArgs = args(req)?;
                Ok(fields(json!({ "stopped": self.watches.stop(a.watch) })))
            }
            "links" => {
                // The second brain's links (links.rs), from each memory's words and files.
                let a: LinksArgs = args(req)?;
                Ok(fields(json!({ "links": crate::links::build_links(&a.mems, &a.file_ids, a.max_per_node, a.min_jaccard) })))
            }
            "brainSave" => {
                // The second brain's links worked out, then brain.json and brain.md written (brain.rs).
                let a: BrainSaveArgs = args(req)?;
                let links = crate::links::build_links(&a.mems, &a.file_ids, a.max_per_node, a.min_jaccard);
                let links = crate::brain::with_edges(&a.nodes, links, &a.edges);
                crate::brain::save(&a.dir, &a.nodes, &links, &a.edges, &a.read)?;
                Ok(fields(json!({ "links": links.len() })))
            }
            "logLines" => {
                // Claude's and Codex's session logs (logscan.rs), read here so main.ts never holds one whole.
                let a: LogLinesArgs = args(req)?;
                let lines = if a.last { crate::logscan::last(&a.path, &a.has)?.into_iter().collect() } else { crate::logscan::all(&a.path, &a.has)? };
                Ok(fields(json!({ "lines": lines })))
            }
            #[cfg(test)]
            "__panic" => panic!("test panic"),
            _ => Err(BAD_REQUEST.to_string()),
        }
    }

    fn open_doc(&mut self, id: u64) -> Result<&mut Open, String> {
        u32::try_from(id).ok().and_then(|id| self.docs.get_mut(&id)).ok_or_else(|| NOT_OPEN.to_string())
    }

    /// Opens `path` as a new document. If the same path (compared as given) is already open, that
    /// document is dropped first and its journal file is left on disk: the new document replays
    /// it, so the unsaved edits carry over and two documents never share one journal.
    fn open(&mut self, path: &Path) -> Result<Fields, String> {
        self.docs.retain(|_, (doc, _)| doc.path().map(Path::as_os_str) != Some(path.as_os_str()));
        let mut doc = Doc::load(path)?;
        let (journal, recovered) = self.start_journal(&mut doc);
        let id = self.fresh_id();
        let mut f = fields(json!({ "doc": id }));
        f.extend(open_fields(&doc, recovered));
        let f = with_state(&doc, f);
        self.docs.insert(id, (doc, journal));
        Ok(f)
    }

    /// The next document id that is not in use (ids start at 1 and skip any still open on wrap-around).
    fn fresh_id(&mut self) -> u32 {
        while self.docs.contains_key(&self.next_id) { self.next_id = self.next_id.wrapping_add(1).max(1); }
        let id = self.next_id;
        self.next_id = id.wrapping_add(1).max(1);
        id
    }

    /// The journal of a freshly opened document, with whatever it held replayed into the text.
    /// Replay comes first, always: `append` trusts the header of a file that exists, so only a
    /// replay (which deletes a journal that does not match) makes it safe to append. There is no
    /// journal without a journal folder, a stamp, or for a read-only document. Returns the journal
    /// and whether at least one entry was applied.
    fn start_journal(&self, doc: &mut Doc) -> (Option<Journal>, bool) {
        let Some(mut journal) = self.new_journal(doc) else { return (None, false) };
        let applied = journal.replay(doc);
        (Some(journal), applied > 0)
    }

    fn new_journal(&self, doc: &Doc) -> Option<Journal> {
        let dir = self.journal_dir.as_deref()?;
        let path = doc.path()?;
        let stamp = doc.stamp()?;
        if doc.read_only() { return None; }
        let path = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
        Some(Journal::for_doc(dir, &path, stamp, doc.eol()))
    }

    fn reload(&mut self, id: u64) -> Result<Fields, String> {
        let id32 = u32::try_from(id).map_err(|_| NOT_OPEN.to_string())?;
        let (mut doc, old) = self.docs.remove(&id32).ok_or_else(|| NOT_OPEN.to_string())?;
        let result = doc.reload();
        // The reloaded text is the file as it is now, so the journal starts over with its stamp.
        // A failed reload changes nothing, so the old journal is kept as it was.
        let journal = if result.is_err() { old } else {
            match (old, doc.stamp(), doc.read_only()) {
                (Some(mut j), Some(stamp), false) => { j.restart(stamp, doc.eol()); Some(j) }
                (Some(mut j), _, _) => { j.delete(); None }
                (None, _, _) => self.new_journal(&doc).map(|mut j| { j.delete(); j }),   // no journal yet: start one, removing any file an earlier run left for this path
            }
        };
        let answer = result.map(|()| {
            let mut f = fields(json!({ "doc": id32 }));
            f.extend(open_fields(&doc, false));
            with_state(&doc, f)
        });
        self.docs.insert(id32, (doc, journal));
        answer
    }

    fn close(&mut self, id: u64) -> Result<Fields, String> {
        if let Ok(id) = u32::try_from(id) { self.hl.remove(&id); }
        let (_, journal) = u32::try_from(id).ok().and_then(|id| self.docs.remove(&id)).ok_or_else(|| NOT_OPEN.to_string())?;
        if let Some(mut j) = journal { j.delete(); }
        Ok(Fields::new())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::doc::{check_size, MAX_BYTES};
    use crate::testutil::TempDir;
    use serde_json::{json, Value};

    fn call(e: &mut Engine, v: Value) -> Value {
        serde_json::from_str(&e.handle(&serde_json::to_string(&v).unwrap())).unwrap()
    }
    fn edit(id: u64, line: u64, col: u64, text: &str) -> Value {
        json!({"id":id,"op":"edit","doc":1,"start":{"line":line,"col":col},"end":{"line":line,"col":col},"text":text,"kind":"type"})
    }
    fn journal_files(dir: &std::path::Path) -> usize { std::fs::read_dir(dir).unwrap().count() }

    #[test] fn open_lines_edit_save_close() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab\ncd"); let mut e = Engine::new(None);
        let o = call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(o, json!({"id":1,"ok":true,"doc":1,"bytes":5,"eol":"\n","readOnly":false,"recovered":false,"rev":0,"lines":2,"dirty":false}));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":1,"count":5}))["items"], json!([{"text":"cd","len":2}]));
        let r = call(&mut e, json!({"id":3,"op":"edit","doc":1,"start":{"line":0,"col":2},"end":{"line":0,"col":2},"text":"!","kind":"type"}));
        assert_eq!(r, json!({"id":3,"ok":true,"caret":{"line":0,"col":3},"rev":1,"lines":2,"dirty":true}));
        assert_eq!(call(&mut e, json!({"id":4,"op":"save","doc":1}))["dirty"], json!(false));
        assert_eq!(std::fs::read(&f).unwrap(), b"ab!\ncd");
        assert_eq!(call(&mut e, json!({"id":5,"op":"close","doc":1}))["ok"], json!(true));
        assert_eq!(call(&mut e, json!({"id":6,"op":"lines","doc":1,"first":0,"count":1})), json!({"id":6,"ok":false,"error":"That file isn't open"}));
    }
    #[test] fn undo_with_nothing_to_undo() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let u = call(&mut e, json!({"id":2,"op":"undo","doc":1}));
        assert_eq!(u, json!({"id":2,"ok":true,"none":true,"rev":0,"lines":1,"dirty":false}));
        assert_eq!(call(&mut e, json!({"id":3,"op":"redo","doc":1}))["none"], json!(true));
    }
    #[test] fn undo_and_redo_return_the_caret() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        call(&mut e, edit(2, 0, 2, "!"));
        let u = call(&mut e, json!({"id":3,"op":"undo","doc":1}));
        assert_eq!(u, json!({"id":3,"ok":true,"caret":{"line":0,"col":2},"rev":2,"lines":1,"dirty":true}));
        let r = call(&mut e, json!({"id":4,"op":"redo","doc":1}));
        assert_eq!(r["caret"], json!({"line":0,"col":3}));
    }
    #[test] fn watch_needs_an_event_sink_and_links_answer() {
        let t = TempDir::new();
        let mut e = Engine::new(None);
        assert_eq!(call(&mut e, json!({"id":1,"op":"watch","root":t.path(),"ignore":[]}))["error"], json!("Bad request"));
        let mut e = Engine::new(None).with_events(std::sync::Arc::new(|_: &str| {}));
        let r = call(&mut e, json!({"id":2,"op":"watch","root":t.path(),"ignore":["node_modules"]}));
        assert_eq!(r, json!({"id":2,"ok":true,"watch":1}));
        assert_eq!(call(&mut e, json!({"id":3,"op":"unwatch","watch":1})), json!({"id":3,"ok":true,"stopped":true}));
        assert_eq!(call(&mut e, json!({"id":4,"op":"unwatch","watch":1})), json!({"id":4,"ok":true,"stopped":false}));
        let r = call(&mut e, json!({"id":5,"op":"links","minJaccard":0.25,"maxPerNode":null,"fileIds":[["a.rs","f"]],
            "mems":[{"id":"m","words":[],"files":["a.rs"]}]}));
        assert_eq!(r, json!({"id":5,"ok":true,"links":[{"a":"f","b":"m","w":1.0}]}));
        assert_eq!(call(&mut e, json!({"id":6,"op":"links","mems":[]}))["error"], json!("Bad request"));
    }
    #[test] fn find_and_count_shapes() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab\nAB ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let h = call(&mut e, json!({"id":2,"op":"find","doc":1,"query":"ab","matchCase":true,"from":{"line":0,"col":1},"backward":false}));
        assert_eq!(h["hit"], json!({"line":1,"col":3,"len":2}));
        let h = call(&mut e, json!({"id":3,"op":"find","doc":1,"query":"zzz","matchCase":false,"from":{"line":0,"col":0},"backward":false}));
        assert_eq!(h["ok"], json!(true)); assert!(h["hit"].is_null());
        let c = call(&mut e, json!({"id":4,"op":"count","doc":1,"query":"ab","matchCase":false}));
        assert_eq!((c["count"].clone(), c["capped"].clone()), (json!(3), json!(false)));
    }
    #[test] fn find_all_shape() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab\r\nAB ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let r = call(&mut e, json!({"id":2,"op":"findAll","doc":1,"query":"ab","matchCase":false,"limit":100}));
        assert_eq!(r, json!({"id":2,"ok":true,"hits":[0,0,1,0,1,3],"len":2,"capped":false,"rev":0,"lines":2,"dirty":false}));
        let r = call(&mut e, json!({"id":3,"op":"findAll","doc":1,"query":"ab","matchCase":true,"limit":1}));
        assert_eq!((r["hits"].clone(), r["capped"].clone()), (json!([0,0]), json!(true)));
        let r = call(&mut e, json!({"id":4,"op":"findAll","doc":1,"query":"😀","matchCase":true,"limit":u64::MAX}));
        assert_eq!((r["hits"].clone(), r["len"].clone()), (json!([]), json!(2)));
        assert_eq!(call(&mut e, json!({"id":5,"op":"findAll","doc":1,"query":"ab","matchCase":true}))["error"], json!("Bad request"));
    }
    #[test] fn lint_shape() {
        let t = TempDir::new(); let f = t.file("f.py", b"if x\r\n    y\r\n"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let r = call(&mut e, json!({"id":2,"op":"lint","doc":1,"kind":"py"}));
        assert_eq!(r, json!({"id":2,"ok":true,"diags":[
            {"line":0,"col":4,"len":1,"msg":"Expected ':' after the 'if' line"},
            {"line":1,"col":0,"len":4,"msg":"Unexpected indent"}],"rev":0,"lines":3,"dirty":false}));
        assert_eq!(call(&mut e, json!({"id":3,"op":"lint","doc":1,"kind":"cobol"}))["error"], json!("Bad request"));
        assert_eq!(call(&mut e, json!({"id":4,"op":"lint","doc":1}))["error"], json!("Bad request"));
        let g = t.file("g.json", &vec![b' '; crate::lint::LINT_MAX + 1]);
        call(&mut e, json!({"id":5,"op":"open","path":g}));
        let r = call(&mut e, json!({"id":6,"op":"lint","doc":2,"kind":"json"}));
        assert_eq!((r["diags"].clone(), r["skipped"].clone()), (json!([]), json!(true)));
    }
    #[test] fn tokens_shape() {
        let t = TempDir::new(); let f = t.file("f.js", b"let a"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let lexers = json!({"t":{"source":"(?<kw>\\b(?:let|if)\\b)","flags":"g","incremental":true},"bad":{"source":"(","flags":"g","incremental":true}});
        assert_eq!(call(&mut e, json!({"id":2,"op":"hlDefine","lexers":lexers}))["failed"], json!(["bad"]));
        let r = call(&mut e, json!({"id":3,"op":"tokens","doc":1,"lexer":"t","first":0,"count":10}));
        assert_eq!(r, json!({"id":3,"ok":true,"starts":[0,3],"kinds":["kw",null],"rev":0,"lines":1,"dirty":false}));
    }
    #[test] fn unknown_lexer_error() {
        let t = TempDir::new(); let f = t.file("f.js", b"let a"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(call(&mut e, json!({"id":2,"op":"tokens","doc":1,"lexer":"zz","first":0,"count":1}))["error"], json!("Unknown lexer"));
    }
    #[test] fn tokens_follow_edits() {
        let t = TempDir::new(); let f = t.file("f.js", b"let a\r\nlet b"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        call(&mut e, json!({"id":2,"op":"hlDefine","lexers":{"t":{"source":"(?<kw>\\b(?:let|if)\\b)","flags":"g","incremental":true}}}));
        call(&mut e, json!({"id":3,"op":"tokens","doc":1,"lexer":"t","first":0,"count":9}));
        call(&mut e, edit(4, 0, 0, "if "));
        let r = call(&mut e, json!({"id":5,"op":"tokens","doc":1,"lexer":"t","first":0,"count":9}));
        // "if let a\nlet b": the CRLF counts as one unit, as on the page
        assert_eq!((r["starts"].clone(), r["kinds"].clone()), (json!([0,2,3,6,9,12]), json!(["kw",null,"kw",null,"kw",null])));
        assert_eq!(call(&mut e, json!({"id":6,"op":"tokens","doc":1,"lexer":"t","first":1,"count":1}))["starts"], json!([9,12]));
    }
    #[test] fn walk_and_grep_shapes() {
        let t = TempDir::new(); t.dir("src"); t.dir("node_modules");
        t.file("src/a.txt", b"one\nTwo two"); t.file("node_modules/b.txt", b"two");
        let mut e = Engine::new(None);
        let r = call(&mut e, json!({"id":1,"op":"walk","root":t.path(),"ignore":["node_modules"],"max":10}));
        assert_eq!(r, json!({"id":1,"ok":true,"files":["src/a.txt"]}));
        let r = call(&mut e, json!({"id":2,"op":"grep","root":t.path(),"ignore":["node_modules"],"maxFiles":10,"query":"two","matchCase":false,"limit":500}));
        assert_eq!(r, json!({"id":2,"ok":true,"hits":[{"path":"src/a.txt","line":1,"col":0,"text":"Two two"}]}));
        let r = call(&mut e, json!({"id":3,"op":"grep","root":t.path(),"ignore":[],"maxFiles":10,"query":"two","matchCase":true,"limit":500}));
        let mut paths: Vec<Value> = r["hits"].as_array().unwrap().iter().map(|h| h["path"].clone()).collect(); paths.sort_by_key(|p| p.to_string());
        assert_eq!(paths, [json!("node_modules/b.txt"), json!("src/a.txt")]);
        assert_eq!(call(&mut e, json!({"id":4,"op":"grep","root":t.path(),"ignore":[],"maxFiles":10,"query":7,"matchCase":true,"limit":5}))["error"], json!("Bad request"));
        assert_eq!(call(&mut e, json!({"id":5,"op":"walk","root":t.path()}))["error"], json!("Bad request"));
    }
    #[test] fn grep_regex_and_grep_files_shapes() {
        let t = TempDir::new(); t.dir("src");
        t.file("src/a.txt", b"one\nTwo two"); t.file("b.txt", b"tw0");
        let mut e = Engine::new(None);
        let r = call(&mut e, json!({"id":1,"op":"grepFiles","root":t.path(),"files":["src/a.txt"],"query":r"t\w+","matchCase":false,"regex":true,"limit":500}));
        assert_eq!(r, json!({"id":1,"ok":true,"hits":[{"path":"src/a.txt","line":1,"col":0,"text":"Two two"}]}));
        let r = call(&mut e, json!({"id":2,"op":"grepFiles","root":t.path(),"files":["b.txt","src/a.txt"],"query":"tw","matchCase":true,"limit":500}));
        assert_eq!(r["hits"].as_array().unwrap().iter().map(|h| h["path"].clone()).collect::<Vec<_>>(), [json!("b.txt"), json!("src/a.txt")]);
        let r = call(&mut e, json!({"id":3,"op":"grep","root":t.path(),"ignore":[],"maxFiles":10,"query":r"tw\d","matchCase":true,"regex":true,"limit":500}));
        assert_eq!(r["hits"], json!([{"path":"b.txt","line":0,"col":0,"text":"tw0"}]));
        let r = call(&mut e, json!({"id":4,"op":"grepFiles","root":t.path(),"files":["b.txt"],"query":"(?<=t)w","matchCase":true,"regex":true,"limit":500}));
        assert_eq!(r, json!({"id":4,"ok":false,"error":"The engine can't run that regex"}));
        let r = call(&mut e, json!({"id":5,"op":"grepFiles","root":t.path(),"files":["b.txt"],"query":"","matchCase":true,"regex":true,"limit":500}));
        assert_eq!(r["hits"], json!([]));
        assert_eq!(call(&mut e, json!({"id":6,"op":"grepFiles","root":t.path(),"query":"x","matchCase":true,"limit":5}))["error"], json!("Bad request"));
    }
    #[test] fn text_returns_the_range() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab\r\ncd"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let r = call(&mut e, json!({"id":2,"op":"text","doc":1,"start":{"line":0,"col":1},"end":{"line":1,"col":1}}));
        assert_eq!(r["text"], json!("b\nc"));
    }
    #[test] fn changed_reports_outside_edits_and_reload_picks_them_up() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(call(&mut e, json!({"id":2,"op":"changed","doc":1}))["changed"], json!(false));
        std::fs::write(&f, b"abcdef").unwrap();
        assert_eq!(call(&mut e, json!({"id":3,"op":"changed","doc":1}))["changed"], json!(true));
        let r = call(&mut e, json!({"id":4,"op":"reload","doc":1}));
        assert_eq!(r["bytes"], json!(6)); assert_eq!(r["recovered"], json!(false)); assert_eq!(r["doc"], json!(1));
        assert_eq!(call(&mut e, json!({"id":5,"op":"changed","doc":1}))["changed"], json!(false));
    }
    #[test] fn read_only_edit_is_refused_with_the_message() {
        let t = TempDir::new(); let f = t.file("f.bin", &[b'a', 0xFF]); let mut e = Engine::new(None);
        assert_eq!(call(&mut e, json!({"id":1,"op":"open","path":f}))["readOnly"], json!(true));
        assert_eq!(call(&mut e, edit(2, 0, 0, "x")), json!({"id":2,"ok":false,"error":"This file isn't valid UTF-8, so it can't be edited here"}));
    }
    #[test] fn open_failure_is_an_error_reply() {
        let t = TempDir::new(); let mut e = Engine::new(None);
        let r = call(&mut e, json!({"id":1,"op":"open","path":t.path().join("missing.txt")}));
        assert_eq!(r["ok"], json!(false)); assert!(r["error"].as_str().unwrap().starts_with("Couldn't open that file"));
    }
    #[test] fn bad_requests_do_not_panic() {
        let mut e = Engine::new(None);
        assert_eq!(e.handle("not json"), r#"{"id":null,"ok":false,"error":"Bad request"}"#);
        assert_eq!(e.handle(""), r#"{"id":null,"ok":false,"error":"Bad request"}"#);
        assert_eq!(e.handle("[1,2]"), r#"{"id":null,"ok":false,"error":"Bad request"}"#);
        assert_eq!(call(&mut e, json!({"id":9,"op":"nope"})), json!({"id":9,"ok":false,"error":"Bad request"}));
        assert_eq!(call(&mut e, json!({"id":9})), json!({"id":9,"ok":false,"error":"Bad request"}));
        assert_eq!(call(&mut e, json!({"id":9,"op":"lines","doc":1}))["ok"], json!(false));   // missing fields
        assert_eq!(call(&mut e, json!({"id":9,"op":"open"}))["ok"], json!(false));
    }
    #[test] fn replies_put_id_then_ok_first() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        let line = e.handle(&json!({"id":"x7","op":"open","path":f}).to_string());
        assert!(line.starts_with(r#"{"id":"x7","ok":true,"doc":1,"#), "{line}");
    }
    #[test] fn wild_positions_do_not_panic() {
        let t = TempDir::new(); let f = t.file("f.txt", "a😀\n".as_bytes()); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        for (l, c) in [(u32::MAX as u64, 0u64), (0, u32::MAX as u64), (0, 2), (5, 5), (u64::MAX, u64::MAX)] {
            assert_eq!(call(&mut e, json!({"id":2,"op":"edit","doc":1,"start":{"line":l,"col":c},"end":{"line":l,"col":c},"text":"x","kind":"type"}))["ok"], json!(true));
            assert_eq!(call(&mut e, json!({"id":3,"op":"lines","doc":1,"first":l,"count":u32::MAX}))["ok"], json!(true));
            assert_eq!(call(&mut e, json!({"id":4,"op":"lines","doc":1,"first":0,"count":u64::MAX}))["ok"], json!(true));
            assert_eq!(call(&mut e, json!({"id":5,"op":"text","doc":1,"start":{"line":l,"col":c},"end":{"line":0,"col":0}}))["ok"], json!(true));
            assert_eq!(call(&mut e, json!({"id":6,"op":"find","doc":1,"query":"x","matchCase":false,"from":{"line":l,"col":c},"backward":false}))["ok"], json!(true));
        }
    }
    #[test] fn crash_then_open_recovers() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j");
        { let mut e = Engine::new(Some(jd.clone())); call(&mut e, json!({"id":1,"op":"open","path":f})); call(&mut e, json!({"id":2,"op":"edit","doc":1,"start":{"line":0,"col":0},"end":{"line":0,"col":0},"text":"X","kind":"type"})); }
        let mut e = Engine::new(Some(jd)); let o = call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(o["recovered"], json!(true)); assert_eq!(o["dirty"], json!(true));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":0,"count":1}))["items"][0]["text"], json!("Xab"));
    }
    #[test] fn undo_and_redo_are_journaled_and_replayed() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j");
        { let mut e = Engine::new(Some(jd.clone())); call(&mut e, json!({"id":1,"op":"open","path":f}));
          call(&mut e, edit(2, 0, 0, "X")); call(&mut e, edit(3, 0, 1, "Y"));
          call(&mut e, json!({"id":4,"op":"undo","doc":1}));
          call(&mut e, json!({"id":5,"op":"undo","doc":1}));
          call(&mut e, json!({"id":6,"op":"redo","doc":1}));
          call(&mut e, json!({"id":7,"op":"redo","doc":1})); }
        let mut e = Engine::new(Some(jd)); let o = call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(o["recovered"], json!(true));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":0,"count":1}))["items"][0]["text"], json!("XYab"));
    }
    #[test] fn nothing_to_undo_is_not_journaled() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        call(&mut e, json!({"id":2,"op":"undo","doc":1}));
        assert_eq!(journal_files(&jd), 0);
    }
    #[test] fn stale_journal_is_not_extended() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j");
        { let mut e = Engine::new(Some(jd.clone())); call(&mut e, json!({"id":1,"op":"open","path":f})); call(&mut e, edit(2, 0, 0, "X")); }
        std::fs::write(&f, b"different").unwrap();   // the file changed under the journal
        let mut e = Engine::new(Some(jd.clone()));
        let o = call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(o["recovered"], json!(false)); assert_eq!(o["dirty"], json!(false));
        call(&mut e, edit(2, 0, 0, "Z"));
        drop(e);
        let mut e = Engine::new(Some(jd)); let o = call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(o["recovered"], json!(true));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":0,"count":1}))["items"][0]["text"], json!("Zdifferent"));
    }
    #[test] fn close_deletes_the_journal_and_save_restarts_it() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(journal_files(&jd), 0);
        call(&mut e, edit(2, 0, 0, "X")); assert_eq!(journal_files(&jd), 1);
        call(&mut e, json!({"id":3,"op":"save","doc":1})); assert_eq!(journal_files(&jd), 0);
        call(&mut e, edit(4, 0, 0, "Y")); assert_eq!(journal_files(&jd), 1);
        call(&mut e, json!({"id":5,"op":"close","doc":1})); assert_eq!(journal_files(&jd), 0);
    }
    #[test] fn failed_save_keeps_the_journal() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        call(&mut e, edit(2, 0, 0, "X"));
        std::fs::remove_file(&f).unwrap(); std::fs::create_dir(&f).unwrap();   // the path is now a folder: the rename cannot land
        assert_eq!(call(&mut e, json!({"id":3,"op":"save","doc":1}))["ok"], json!(false));
        assert_eq!(journal_files(&jd), 1);
    }
    #[test] fn reload_restarts_the_journal() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        call(&mut e, edit(2, 0, 0, "X")); assert_eq!(journal_files(&jd), 1);
        std::fs::write(&f, b"other").unwrap();
        let r = call(&mut e, json!({"id":3,"op":"reload","doc":1}));
        assert_eq!((r["recovered"].clone(), r["dirty"].clone()), (json!(false), json!(false)));
        assert_eq!(journal_files(&jd), 0);
        call(&mut e, edit(4, 0, 0, "Q")); assert_eq!(journal_files(&jd), 1);
        drop(e);
        let mut e = Engine::new(Some(jd));
        assert_eq!(call(&mut e, json!({"id":1,"op":"open","path":f}))["recovered"], json!(true));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":0,"count":1}))["items"][0]["text"], json!("Qother"));
    }
    #[test] fn read_only_documents_get_no_journal() {
        let t = TempDir::new(); let f = t.file("f.bin", &[0xFF]); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        assert_eq!(call(&mut e, json!({"id":1,"op":"open","path":f}))["readOnly"], json!(true));
        assert!(e.docs[&1].1.is_none());
        call(&mut e, edit(2, 0, 0, "x"));
        assert!(e.docs[&1].1.is_none());
        assert_eq!(journal_files(&jd), 0);
        // an ordinary document in the same engine does get one
        let g = t.file("g.txt", b"ab");
        call(&mut e, json!({"id":3,"op":"open","path":g}));
        assert!(e.docs[&2].1.is_some());
    }
    #[test] fn find_and_count_require_all_their_fields() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let bad = json!({"id":2,"ok":false,"error":"Bad request"});
        assert_eq!(call(&mut e, json!({"id":2,"op":"find","doc":1,"query":"a","from":{"line":0,"col":0},"backward":false})), bad);
        assert_eq!(call(&mut e, json!({"id":2,"op":"find","doc":1,"query":"a","matchCase":true,"backward":false})), bad);
        assert_eq!(call(&mut e, json!({"id":2,"op":"find","doc":1,"query":"a","matchCase":true,"from":{"line":0,"col":0}})), bad);
        assert_eq!(call(&mut e, json!({"id":2,"op":"count","doc":1,"query":"a"})), bad);
        assert_eq!(call(&mut e, json!({"id":2,"op":"count","doc":1,"query":"a","matchCase":true}))["count"], json!(1));
    }
    #[test] fn opening_an_open_path_again_carries_the_unsaved_edits_over() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        assert_eq!(call(&mut e, json!({"id":1,"op":"open","path":f}))["doc"], json!(1));
        call(&mut e, edit(2, 0, 0, "X"));
        let o = call(&mut e, json!({"id":3,"op":"open","path":f}));
        assert_eq!(o["doc"], json!(2));
        assert_eq!((o["recovered"].clone(), o["dirty"].clone()), (json!(true), json!(true)));
        assert_eq!(call(&mut e, json!({"id":4,"op":"lines","doc":2,"first":0,"count":1}))["items"][0]["text"], json!("Xab"));
        assert_eq!(call(&mut e, json!({"id":5,"op":"lines","doc":1,"first":0,"count":1})), json!({"id":5,"ok":false,"error":"That file isn't open"}));
        assert_eq!(journal_files(&jd), 1);
        // the new document keeps journaling into the same single file
        call(&mut e, json!({"id":6,"op":"edit","doc":2,"start":{"line":0,"col":0},"end":{"line":0,"col":0},"text":"Y","kind":"type"}));
        assert_eq!(journal_files(&jd), 1);
        drop(e);
        let mut e = Engine::new(Some(jd));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(call(&mut e, json!({"id":2,"op":"lines","doc":1,"first":0,"count":1}))["items"][0]["text"], json!("YXab"));
    }
    #[test] fn opening_a_clean_open_path_again_is_not_recovered() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j"); let mut e = Engine::new(Some(jd.clone()));
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        let o = call(&mut e, json!({"id":2,"op":"open","path":f}));
        assert_eq!((o["doc"].clone(), o["recovered"].clone(), o["dirty"].clone()), (json!(2), json!(false), json!(false)));
        assert_eq!(call(&mut e, json!({"id":3,"op":"lines","doc":1,"first":0,"count":1}))["error"], json!("That file isn't open"));
        assert_eq!(journal_files(&jd), 0);
    }
    #[test] fn too_large_is_refused() {
        assert_eq!(check_size(MAX_BYTES), Ok(()));
        assert_eq!(check_size(MAX_BYTES + 1), Err("This file is larger than 2 GB".to_string()));
    }
    #[test] fn a_panic_is_answered_and_drops_the_named_document() {
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        assert_eq!(call(&mut e, json!({"id":2,"op":"__panic","doc":1})), json!({"id":2,"ok":false,"error":"The engine hit an internal error"}));
        assert_eq!(call(&mut e, json!({"id":3,"op":"lines","doc":1,"first":0,"count":1}))["error"], json!("That file isn't open"));
        assert_eq!(call(&mut e, json!({"id":4,"op":"open","path":f}))["doc"], json!(2));   // the engine keeps serving
    }
    // ---- crash journal replay after save + undo/redo (final review C1) ----

    fn whole_text(e: &mut Engine, doc: u64) -> String {
        let r = call(e, json!({"id":90,"op":"text","doc":doc,"start":{"line":0,"col":0},"end":{"line":u32::MAX,"col":u32::MAX}}));
        assert_eq!(r["ok"], json!(true), "{r}");
        r["text"].as_str().unwrap().to_string()
    }
    fn op(e: &mut Engine, name: &str, doc: u64) -> Value {
        let r = call(e, json!({"id":91,"op":name,"doc":doc}));
        assert_eq!(r["ok"], json!(true), "{name}: {r}");
        r
    }
    fn edit_at(e: &mut Engine, doc: u64, start: (u64, u64), end: (u64, u64), text: &str, kind: &str) -> Value {
        let r = call(e, json!({"id":92,"op":"edit","doc":doc,"start":{"line":start.0,"col":start.1},"end":{"line":end.0,"col":end.1},"text":text,"kind":kind}));
        assert_eq!(r["ok"], json!(true), "{r}");
        r
    }
    fn open_path(e: &mut Engine, f: &std::path::Path) -> Value {
        let o = call(e, json!({"id":93,"op":"open","path":f}));
        assert_eq!(o["ok"], json!(true), "{o}");
        o
    }
    fn numbered_lines(n: usize) -> Vec<u8> { (0..n).map(|i| format!("line {i}\n")).collect::<String>().into_bytes() }

    #[test] fn replay_after_save_then_undo_then_edit_elsewhere_keeps_the_text() {   // C1 (a)
        let t = TempDir::new(); let f = t.file("f.txt", &numbered_lines(300)); let jd = t.dir("j");
        let before = {
            let mut e = Engine::new(Some(jd.clone())); open_path(&mut e, &f);
            let pasted: String = (0..100).map(|i| format!("pasted {i}\n")).collect();
            edit_at(&mut e, 1, (0, 0), (0, 0), &pasted, "paste");
            op(&mut e, "save", 1);
            op(&mut e, "undo", 1);
            edit_at(&mut e, 1, (200, 0), (200, 0), "TYPED", "type");
            whole_text(&mut e, 1)
        };
        let mut e = Engine::new(Some(jd)); let o = open_path(&mut e, &f);
        assert_eq!((o["recovered"].clone(), o["dirty"].clone()), (json!(true), json!(true)));
        assert_eq!(whole_text(&mut e, 1), before);
        assert!(before.contains("line 199\nTYPEDline 200\n"));
    }
    #[test] fn replay_after_save_then_undo_keeps_the_text() {   // C1 (b)
        let t = TempDir::new(); let f = t.file("f.txt", b"ab\ncd"); let jd = t.dir("j");
        let before = {
            let mut e = Engine::new(Some(jd.clone())); open_path(&mut e, &f);
            edit_at(&mut e, 1, (1, 0), (1, 0), "XY", "type");
            op(&mut e, "save", 1);
            op(&mut e, "undo", 1);
            whole_text(&mut e, 1)
        };
        assert_eq!(before, "ab\ncd");
        let mut e = Engine::new(Some(jd)); let o = open_path(&mut e, &f);
        assert_eq!((o["recovered"].clone(), o["dirty"].clone()), (json!(true), json!(true)));
        assert_eq!(whole_text(&mut e, 1), before);
    }
    #[test] fn replay_of_edit_edit_undo_redo_edit_keeps_the_text() {   // C1 (c)
        let t = TempDir::new(); let f = t.file("f.txt", b"one\r\ntwo\r\n"); let jd = t.dir("j");
        let before = {
            let mut e = Engine::new(Some(jd.clone())); open_path(&mut e, &f);
            edit_at(&mut e, 1, (0, 3), (0, 3), "!\n", "paste");
            edit_at(&mut e, 1, (2, 0), (2, 0), "Z", "type");
            op(&mut e, "undo", 1);
            op(&mut e, "redo", 1);
            edit_at(&mut e, 1, (0, 0), (1, 0), "", "delete");
            whole_text(&mut e, 1)
        };
        let mut e = Engine::new(Some(jd)); open_path(&mut e, &f);
        assert_eq!(whole_text(&mut e, 1), before);
    }
    #[test] fn replay_keeps_the_line_ending_a_save_does_not_reset() {
        // A CRLF document saved with no CRLF left: a fresh load would detect "\n", but the live
        // document still inserts "\r\n". The replay must insert the same bytes.
        let t = TempDir::new(); let f = t.file("f.txt", b"a\r\nb"); let jd = t.dir("j");
        {
            let mut e = Engine::new(Some(jd.clone())); open_path(&mut e, &f);
            edit_at(&mut e, 1, (0, 1), (1, 0), "", "delete");
            op(&mut e, "save", 1);
            assert_eq!(std::fs::read(&f).unwrap(), b"ab");
            edit_at(&mut e, 1, (0, 1), (0, 1), "\n", "type");
            op(&mut e, "undo", 1); op(&mut e, "redo", 1);
            edit_at(&mut e, 1, (1, 1), (1, 1), "!", "type");
        }
        let mut e = Engine::new(Some(jd)); open_path(&mut e, &f);
        assert_eq!(whole_text(&mut e, 1), "a\nb!");
        op(&mut e, "save", 1);
        assert_eq!(std::fs::read(&f).unwrap(), b"a\r\nb!");
    }
    #[test] fn an_old_format_undo_line_ends_the_replay() {   // C1 (f)
        let t = TempDir::new(); let f = t.file("f.txt", b"ab"); let jd = t.dir("j");
        { let mut e = Engine::new(Some(jd.clone())); open_path(&mut e, &f); edit_at(&mut e, 1, (0, 0), (0, 0), "X", "type"); }
        let jf = std::fs::read_dir(&jd).unwrap().next().unwrap().unwrap().path();
        let mut body = std::fs::read(&jf).unwrap();
        let good_len = body.len();
        body.extend_from_slice(b"{\"op\":\"undo\"}\n{\"op\":\"edit\",\"start\":{\"line\":0,\"col\":0},\"end\":{\"line\":0,\"col\":0},\"text\":\"Z\",\"kind\":\"type\"}\n");
        std::fs::write(&jf, &body).unwrap();
        let mut e = Engine::new(Some(jd)); let o = open_path(&mut e, &f);
        assert_eq!((o["recovered"].clone(), o["dirty"].clone()), (json!(true), json!(true)));
        assert_eq!(whole_text(&mut e, 1), "Xab");
        assert_eq!(std::fs::read(&jf).unwrap().len(), good_len);   // the old-format tail is cut off
    }

    /// A small deterministic generator (an LCG), so a failure names its seed and step.
    struct Rng(u64);
    impl Rng {
        fn below(&mut self, n: usize) -> usize {
            self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            ((self.0 >> 33) as usize) % n
        }
    }

    /// Presses undo until there is nothing left; every undo must answer ok and leave a text that
    /// existed at some earlier point.
    fn undo_to_the_bottom(e: &mut Engine, doc: u64, seen: &std::collections::HashSet<String>, ctx: &str) {
        for _ in 0..10_000 {
            let r = call(e, json!({"id":94,"op":"undo","doc":doc}));
            assert_eq!(r["ok"], json!(true), "{ctx}: undo failed: {r}");
            if r["none"] == json!(true) { return; }
            let text = whole_text(e, doc);
            assert!(seen.contains(&text), "{ctx}: undo produced a text that never existed: {text:?}");
        }
        panic!("{ctx}: undo never ran out");
    }

    #[test] fn replay_matches_the_live_text_under_random_edits_undos_redos_saves_and_drops() {   // C1 (d) and (e)
        const PIECES: [&str; 9] = ["", "x", "yz", "\n", "😀", "a\nb", "\r\n", "long piece of text", "q"];
        const KINDS: [&str; 4] = ["type", "delete", "paste", "other"];
        let mut reopens = 0;
        for seed in 1..=32u64 {
            let t = TempDir::new(); let f = t.file("f.txt", b"one\r\ntwo\r\nthree"); let jd = t.dir("j");
            let mut rng = Rng(seed);
            let mut e = Engine::new(Some(jd.clone()));
            let mut doc = open_path(&mut e, &f)["doc"].as_u64().unwrap();
            let mut seen = std::collections::HashSet::new();
            seen.insert(whole_text(&mut e, doc));
            let mut caret = (0u64, 0u64);
            for step in 0..300 {
                let ctx = format!("seed {seed} step {step}");
                match rng.below(12) {
                    0..=2 => {   // keep typing at the caret, so typed steps join
                        let r = edit_at(&mut e, doc, caret, caret, ["a", "b", " "][rng.below(3)], "type");
                        caret = (r["caret"]["line"].as_u64().unwrap(), r["caret"]["col"].as_u64().unwrap());
                    }
                    3..=5 => {
                        let lines = call(&mut e, json!({"id":95,"op":"lines","doc":doc,"first":0,"count":0}))["lines"].as_u64().unwrap();
                        let mut pos = || (rng.below(lines as usize + 1) as u64, rng.below(14) as u64);
                        let (a, b) = (pos(), pos());
                        let b = if rng.below(2) == 0 { a } else { b };
                        let r = edit_at(&mut e, doc, a, b, PIECES[rng.below(PIECES.len())], KINDS[rng.below(KINDS.len())]);
                        caret = (r["caret"]["line"].as_u64().unwrap(), r["caret"]["col"].as_u64().unwrap());
                    }
                    6 | 7 => { op(&mut e, "undo", doc); }
                    8 => { op(&mut e, "redo", doc); }
                    9 => { op(&mut e, "save", doc); }
                    _ => {
                        reopens += 1;
                        let (text, dirty) = (whole_text(&mut e, doc), op(&mut e, "changed", doc)["dirty"].clone());
                        if rng.below(2) == 0 { drop(e); e = Engine::new(Some(jd.clone())); }   // a crash; otherwise a page reload re-opening the path
                        let o = open_path(&mut e, &f);
                        doc = o["doc"].as_u64().unwrap();
                        assert_eq!(whole_text(&mut e, doc), text, "{ctx}: replayed text differs");
                        assert_eq!(o["dirty"], dirty, "{ctx}: dirty differs");
                        if rng.below(3) == 0 { undo_to_the_bottom(&mut e, doc, &seen, &ctx); }
                    }
                }
                seen.insert(whole_text(&mut e, doc));
            }
            // a final drop at the very end, then undo all the way down
            let text = whole_text(&mut e, doc);
            drop(e); let mut e = Engine::new(Some(jd.clone()));
            let doc = open_path(&mut e, &f)["doc"].as_u64().unwrap();
            assert_eq!(whole_text(&mut e, doc), text, "seed {seed}: final replay differs");
            undo_to_the_bottom(&mut e, doc, &seen, &format!("seed {seed} final"));
        }
        assert!(reopens > 100, "only {reopens} reopens");
    }

    #[test] fn edit_kind_wire_names() {
        use crate::doc::EditKind;
        assert_eq!(serde_json::to_string(&EditKind::Type).unwrap(), r#""type""#);
        assert_eq!(serde_json::to_string(&EditKind::Delete).unwrap(), r#""delete""#);
        assert_eq!(serde_json::to_string(&EditKind::Paste).unwrap(), r#""paste""#);
        assert_eq!(serde_json::to_string(&EditKind::Other).unwrap(), r#""other""#);
        let t = TempDir::new(); let f = t.file("f.txt", b"abcd"); let mut e = Engine::new(None);
        call(&mut e, json!({"id":1,"op":"open","path":f}));
        for kind in ["type", "delete", "paste", "other"] {
            let r = call(&mut e, json!({"id":2,"op":"edit","doc":1,"start":{"line":0,"col":0},"end":{"line":0,"col":0},"text":"x","kind":kind}));
            assert_eq!(r["ok"], json!(true), "{kind}");
        }
        let r = call(&mut e, json!({"id":3,"op":"edit","doc":1,"start":{"line":0,"col":0},"end":{"line":0,"col":0},"text":"x","kind":"Type"}));
        assert_eq!(r["ok"], json!(false));
    }
}
