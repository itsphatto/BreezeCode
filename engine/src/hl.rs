//! Syntax colours for the page. The lexers are the page's own JavaScript regexes (languages.ts, sent by `hlDefine`),
//! run with `regress` in JS's non-unicode mode over the page's UTF-16 text, so every token lands where the page's
//! `fullToks` would put it. `full` is `fullToks`; the HTML, PHP and CSS special cases are ports of `htmlToks`,
//! `phpToks` and `markSelectors`, with their inner regexes also sent by the page.

use std::collections::HashMap;
use std::sync::Arc;

use regress::{Match, Regex};

/// Texts past this many units show as plain text (languages.ts HL_MAX).
pub const HL_MAX: usize = 5 * 1024 * 1024;
/// Non-incremental lexers past this many units keep shifted tokens while typing (languages.ts HL_EXACT_MAX).
pub const HL_EXACT_MAX: usize = 400_000;

/// One lexer as the page sends it.
pub struct LexerDef { pub source: String, pub flags: String, pub incremental: bool }

struct Lexer { re: Regex, incremental: bool, names: Vec<Arc<str>> }

/// The lexers the page has defined in this engine process.
pub struct Lexers { map: HashMap<String, Lexer>, tag: Arc<str> }

/// A token stream: token k runs from `starts[k]` to `starts[k + 1]` (or the end). Never empty.
#[derive(Clone, Debug, PartialEq)]
pub struct Toks { pub starts: Vec<u32>, pub kinds: Vec<Option<Arc<str>>> }

/// Contiguous pieces of the text: (kind, length in units).
type Pieces = Vec<(Option<Arc<str>>, usize)>;

/// The named groups of a JS pattern, in order: `(?<name>`, not `(?<=` or `(?<!`.
fn group_names(src: &str) -> Vec<Arc<str>> {
    let b = src.as_bytes();
    let mut out: Vec<Arc<str>> = Vec::new();
    let mut i = 0;
    while i + 3 < b.len() {
        if b[i] == b'\\' { i += 2; continue; }
        if &b[i..i + 3] == b"(?<" && b[i + 3] != b'=' && b[i + 3] != b'!' {
            if let Some(end) = src[i + 3..].find('>') {
                let name = &src[i + 3..i + 3 + end];
                if !out.iter().any(|n| &**n == name) { out.push(Arc::from(name)); }
                i += 3 + end;
                continue;
            }
        }
        i += 1;
    }
    out
}

/// JS's `trim()` whitespace: WhiteSpace and LineTerminator.
fn js_space(c: u16) -> bool {
    matches!(c, 0x09..=0x0D | 0x20 | 0xA0 | 0x1680 | 0x2000..=0x200A | 0x2028 | 0x2029 | 0x202F | 0x205F | 0x3000 | 0xFEFF)
}

impl Default for Lexers { fn default() -> Self { Self::new() } }

impl Lexers {
    pub fn new() -> Lexers { Lexers { map: HashMap::new(), tag: Arc::from("tag") } }

    /// Compiles each lexer (replacing one of the same name). Returns the names that failed, sorted; they are dropped,
    /// so the page keeps lexing those itself.
    pub fn define(&mut self, defs: HashMap<String, LexerDef>) -> Vec<String> {
        let mut failed = Vec::new();
        for (name, d) in defs {
            let flags: String = d.flags.chars().filter(|&c| c != 'g').collect();
            match Regex::with_flags(&d.source, flags.as_str()) {
                Ok(re) => { self.map.insert(name, Lexer { re, incremental: d.incremental, names: group_names(&d.source) }); }
                Err(_) => { self.map.remove(&name); failed.push(name); }
            }
        }
        failed.sort();
        failed
    }

    pub fn has(&self, name: &str) -> bool { self.map.contains_key(name) }
    pub fn incremental(&self, name: &str) -> bool { self.map.get(name).is_some_and(|l| l.incremental) }

    /// The named group that matched: the token's kind (languages.ts tokKind).
    fn kind_of(lexer: &Lexer, m: &Match) -> Option<Arc<str>> {
        let (name, _) = m.named_groups().find(|(_, r)| r.is_some())?;
        lexer.names.iter().find(|n| &***n == name).cloned().or_else(|| Some(Arc::from(name)))
    }

    /// languages.ts `lex`, on one slice (its `^`, `$` and lookbehinds see only the slice, as `text.slice` does there).
    fn lex(&self, name: &str, text: &[u16], out: &mut Pieces) {
        let Some(lexer) = self.map.get(name) else {
            if !text.is_empty() { out.push((None, text.len())); }
            return;
        };
        let mut last = 0;
        for m in lexer.re.find_from_ucs2(text, 0) {
            let r = m.range();
            if r.is_empty() { continue; }
            if r.start > last { out.push((None, r.start - last)); }
            let kind = Self::kind_of(lexer, &m);
            if kind.as_deref() == Some("tagblock") { self.lex("html_tag", &text[r.clone()], out); } else { out.push((kind, r.len())); }
            last = r.end;
        }
        if last < text.len() { out.push((None, text.len() - last)); }
    }

    /// CSS: plain text outside any { } block is a selector (languages.ts markSelectors).
    fn mark_selectors(&self, text: &[u16], toks: Pieces) -> Pieces {
        let mut depth = 0usize;
        let mut out = Pieces::new();
        let mut at = 0;
        let part = |p: &[u16], depth: &mut usize, out: &mut Pieces| {
            let brace = |c: u8| p.len() == 1 && p[0] == c as u16;
            if brace(b'{') { *depth += 1; } else if brace(b'}') { *depth = depth.saturating_sub(1); }
            let selector = *depth == 0 && !brace(b'}') && !p.iter().all(|&c| js_space(c));
            out.push((if selector { Some(self.tag.clone()) } else { None }, p.len()));
        };
        for (cls, len) in toks {
            let piece = &text[at..at + len];
            at += len;
            if cls.is_some() { out.push((cls, len)); continue; }
            // `split(/([{}])/)`: the runs between braces, each brace its own part.
            let mut s = 0;
            for i in 0..=piece.len() {
                if i == piece.len() || piece[i] == b'{' as u16 || piece[i] == b'}' as u16 {
                    part(&piece[s..i], &mut depth, &mut out);
                    if i < piece.len() { part(&piece[i..i + 1], &mut depth, &mut out); }
                    s = i + 1;
                }
            }
        }
        out
    }

    /// HTML with its <style> and <script> blocks lexed as CSS and JavaScript (languages.ts htmlToks).
    fn html(&self, text: &[u16], out: &mut Pieces) {
        let Some(emb) = self.map.get("html_embedded") else { return self.lex("html", text, out) };
        let mut last = 0;
        for m in emb.re.find_from_ucs2(text, 0) {
            let (Some(g1), Some(g2), Some(g3)) = (m.group(1), m.group(2), m.group(3)) else { continue }; // a comment
            let start = m.range().start + g1.len();
            self.lex("html", &text[last..start], out);
            let ty = self.map.get("html_type")
                .and_then(|l| l.re.find_from_ucs2(&text[g1.clone()], 0).next())
                .and_then(|t| t.group(1))
                .map(|r| String::from_utf16_lossy(&text[g1.start + r.start..g1.start + r.end]).to_lowercase())
                .unwrap_or_default();
            let inner = &text[g3.clone()];
            if String::from_utf16_lossy(&text[g2]).eq_ignore_ascii_case("style") {
                let mut css = Pieces::new();
                self.lex("css", inner, &mut css);
                out.extend(self.mark_selectors(inner, css));
            } else if ty.is_empty() || self.script_type(&ty) {
                self.lex("js", inner, out);
            } else if ty.contains("json") {
                self.lex("json", inner, out);
            } else if !inner.is_empty() {
                out.push((None, inner.len())); // templates and other data blocks stay plain
            }
            last = start + inner.len();
        }
        self.lex("html", &text[last..], out);
    }

    fn script_type(&self, ty: &str) -> bool {
        let units: Vec<u16> = ty.encode_utf16().collect();
        self.map.get("html_scripttype").is_some_and(|l| l.re.find_from_ucs2(&units, 0).next().is_some())
    }

    /// PHP: the parts between <?php and ?> as PHP, everything around them as HTML (languages.ts phpToks).
    fn php(&self, text: &[u16], out: &mut Pieces) {
        let Some(block) = self.map.get("php_block") else { return self.lex("php", text, out) };
        let mut last = 0;
        for m in block.re.find_from_ucs2(text, 0) {
            let r = m.range();
            if r.start > last { self.html(&text[last..r.start], out); }
            self.lex("php", &text[r.clone()], out);
            last = r.end;
        }
        if last < text.len() { self.html(&text[last..], out); }
    }
}

/// languages.ts `fullToks`: the whole text lexed, empty tokens dropped; `[0] / [None]` when there is nothing to colour.
pub fn full(lx: &Lexers, units: &[u16], lexer: &str) -> Toks {
    let mut pieces = Pieces::new();
    if units.len() <= HL_MAX && lx.has(lexer) {
        match lexer {
            "html" => lx.html(units, &mut pieces),
            "php" => lx.php(units, &mut pieces),
            "css" => { let mut p = Pieces::new(); lx.lex("css", units, &mut p); pieces = lx.mark_selectors(units, p); }
            _ => lx.lex(lexer, units, &mut pieces),
        }
    }
    let mut toks = Toks { starts: Vec::new(), kinds: Vec::new() };
    let mut at = 0u32;
    for (kind, len) in pieces {
        if len == 0 { continue; }
        toks.starts.push(at);
        toks.kinds.push(kind);
        at += len as u32;
    }
    if toks.starts.is_empty() { toks.starts.push(0); toks.kinds.push(None); }
    toks
}

const NL: u16 = b'\n' as u16;
fn line_start(v: &[u16], pos: usize) -> usize { v[..pos].iter().rposition(|&c| c == NL).map_or(0, |i| i + 1) }
fn line_end(v: &[u16], pos: usize) -> usize { v[pos..].iter().position(|&c| c == NL).map_or(v.len(), |i| pos + i) }
/// editcore.ts lineOfOffset: the last token starting at or before `off` (0 when none does).
fn token_at(starts: &[u32], off: i64) -> usize { starts.partition_point(|&s| (s as i64) <= off).saturating_sub(1) }

/// The lengths of the unchanged head and tail of an edit (languages.ts editSpan).
fn edit_span(old: &[u16], new: &[u16]) -> (usize, usize) {
    let min = old.len().min(new.len());
    let p = old.iter().zip(new).take_while(|(a, b)| a == b).count();
    let s = old.iter().rev().zip(new.iter().rev()).take(min - p).take_while(|(a, b)| a == b).count();
    (p, s)
}

#[cfg(test)]
thread_local! { static RELEXED: std::cell::Cell<usize> = const { std::cell::Cell::new(0) }; }

/// languages.ts relex: re-lexes from two lines above the edit until a token falls back in step with the old ones.
fn relex(lexer: &Lexer, prev: &Toks, old: &[u16], text: &[u16]) -> Toks {
    let (p, s) = edit_span(old, text);
    let delta = text.len() as i64 - old.len() as i64;
    let mut from = line_start(text, p);
    for _ in 0..2 { if from == 0 { break; } from = line_start(text, from - 1); }
    let k = token_at(&prev.starts, from as i64);
    let at = prev.starts[k] as usize;
    let mut out = Toks { starts: prev.starts[..k].to_vec(), kinds: prev.kinds[..k].to_vec() };
    // Below the line the edit ends on nothing can see it: a token starting where an old one did means the rest is unchanged.
    let settle = line_end(text, text.len() - s) + 1;
    let push = |out: &mut Toks, kind: Option<Arc<str>>, start: usize| -> bool {
        #[cfg(test)] RELEXED.with(|c| c.set(c.get() + 1));
        if start >= settle {
            let was = start as i64 - delta;
            let j = token_at(&prev.starts, was);
            if prev.starts[j] as i64 == was && prev.kinds[j] == kind {
                out.starts.extend(prev.starts[j..].iter().map(|&x| (x as i64 + delta) as u32));
                out.kinds.extend_from_slice(&prev.kinds[j..]);
                return true;
            }
        }
        out.starts.push(start as u32);
        out.kinds.push(kind);
        false
    };
    let mut last = at;
    for m in lexer.re.find_from_ucs2(text, at) {
        let r = m.range();
        if r.is_empty() { continue; }
        if r.start > last && push(&mut out, None, last) { return out; }
        if push(&mut out, Lexers::kind_of(lexer, &m), r.start) { return out; }
        last = r.end;
    }
    if last < text.len() || out.starts.is_empty() { push(&mut out, None, last); }
    out
}

/// languages.ts shiftToks: the old tokens kept around the edit and moved along with the text after it.
fn shift(prev: &Toks, old: &[u16], text: &[u16]) -> Toks {
    let (p, s) = edit_span(old, text);
    let delta = text.len() as i64 - old.len() as i64;
    let old_end = old.len() - s;
    let k = token_at(&prev.starts, p as i64);
    let mut out = Toks { starts: prev.starts[..=k].to_vec(), kinds: prev.kinds[..=k].to_vec() };
    for j in token_at(&prev.starts, old_end as i64)..prev.starts.len() {
        let at = (prev.starts[j] as i64).max(old_end as i64) + delta;
        if out.starts.last().is_some_and(|&l| at <= l as i64) { out.starts.pop(); out.kinds.pop(); }
        if at < text.len() as i64 { out.starts.push(at as u32); out.kinds.push(prev.kinds[j].clone()); }
    }
    if out.starts.is_empty() { out.starts.push(0); out.kinds.push(None); }
    out
}

/// One document's tokens, kept so the next request re-lexes only around the edits since.
pub struct DocHl { units: Vec<u16>, lexer: String, toks: Toks, exact: bool }

/// The document's whole token stream for `units` (its page text now), brought up to date from the cache.
/// A non-incremental lexer past HL_EXACT_MAX only shifts its old tokens, until a request with `exact`.
pub fn tokens<'a>(cache: &'a mut Option<DocHl>, lx: &Lexers, units: Vec<u16>, lexer: &str, exact: bool) -> (&'a Toks, &'a [u16]) {
    let fresh = cache.as_ref().is_some_and(|c| c.lexer == lexer && c.units == units && (c.exact || !exact));
    if !fresh {
        let prev = cache.take().filter(|c| c.lexer == lexer && lx.has(lexer) && c.units.len() <= HL_MAX && units.len() <= HL_MAX);
        let (toks, exact) = match (&prev, lx.map.get(lexer)) {
            (Some(c), Some(l)) if l.incremental => (relex(l, &c.toks, &c.units, &units), true),
            (Some(c), Some(_)) if units.len() > HL_EXACT_MAX && !exact => (shift(&c.toks, &c.units, &units), false),
            _ => (full(lx, &units, lexer), true),
        };
        *cache = Some(DocHl { units, lexer: lexer.to_string(), toks, exact });
    }
    let c = cache.as_ref().expect("cache was just filled");
    (&c.toks, &c.units)
}

/// The tokens that overlap lines `first .. first + count` of `units`; the first may start before the window.
pub fn window(toks: &Toks, units: &[u16], first: usize, count: usize) -> (Vec<u32>, Vec<Option<Arc<str>>>) {
    let mut line = 0;
    let (mut from, mut to) = (None, units.len());
    if first == 0 { from = Some(0); }
    for (i, &c) in units.iter().enumerate() {
        if c != NL { continue; }
        line += 1;
        if line == first { from = Some(i + 1); }
        if line == first + count { to = i + 1; break; }
    }
    let Some(from) = from else { return (Vec::new(), Vec::new()) };
    let k = token_at(&toks.starts, from as i64);
    let end = k + toks.starts[k..].partition_point(|&s| (s as usize) < to.max(from + 1));
    (toks.starts[k..end].to_vec(), toks.kinds[k..end].to_vec())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn u(s: &str) -> Vec<u16> { s.encode_utf16().collect() }
    pub fn def(lx: &mut Lexers, name: &str, source: &str, incremental: bool) -> Vec<String> {
        lx.define(HashMap::from([(name.to_string(), LexerDef { source: source.into(), flags: "g".into(), incremental })]))
    }
    pub fn t_lexers() -> Lexers {
        let mut lx = Lexers::new();
        def(&mut lx, "t", r#"(?<kw>\b(?:let|if)\b)|(?<str>"[^"\n]*"?)"#, true);
        lx
    }
    pub fn kinds(t: &Toks) -> Vec<Option<&str>> { t.kinds.iter().map(|k| k.as_deref()).collect() }

    #[test] fn plain_tokens() {
        let t = full(&t_lexers(), &u("let a = \"x\""), "t");
        assert_eq!(t.starts, vec![0, 3, 8]);
        assert_eq!(kinds(&t), vec![Some("kw"), None, Some("str")]);
    }

    #[test] fn empty_text() {
        let t = full(&t_lexers(), &[], "t");
        assert_eq!((t.starts, kinds_owned(&t.kinds)), (vec![0], vec![None]));
    }
    fn kinds_owned(k: &[Option<Arc<str>>]) -> Vec<Option<String>> { k.iter().map(|k| k.as_deref().map(String::from)).collect() }

    #[test] fn astral_and_crlf_offsets() {
        let t = full(&t_lexers(), &u("😀 let"), "t");
        assert_eq!(t.starts, vec![0, 3]);
        assert_eq!(kinds(&t), vec![None, Some("kw")]);
    }

    #[test] fn lookbehind_and_backref() {
        let mut lx = Lexers::new();
        assert!(def(&mut lx, "re", r"(?<re>(?<=[=(]\s*)\/[^/\n]+\/)", true).is_empty());
        let t = full(&lx, &u("x = /a/"), "re");
        assert_eq!(t.starts, vec![0, 4]);
        assert_eq!(kinds(&t), vec![None, Some("re")]);
        assert!(def(&mut lx, "emb", r"(<(style|script)\b[^>]*>)([\s\S]*?)(?=<\/\2\s*>|$)", false).is_empty());
    }

    #[test] fn define_reports_failed_lexers() {
        let mut lx = Lexers::new();
        let failed = lx.define(HashMap::from([
            ("ok".to_string(), LexerDef { source: "a".into(), flags: "g".into(), incremental: true }),
            ("bad".to_string(), LexerDef { source: "(?<x>".into(), flags: "g".into(), incremental: true }),
        ]));
        assert_eq!(failed, vec!["bad".to_string()]);
        assert!(lx.has("ok") && !lx.has("bad"));
    }

    #[test] fn unknown_lexer_is_plain() {
        let t = full(&t_lexers(), &u("abc"), "nope");
        assert_eq!((t.starts, kinds(&full(&t_lexers(), &u("abc"), "nope"))), (vec![0], vec![None]));
    }

    #[test] fn over_hl_max_is_plain() {
        let t = full(&t_lexers(), &vec![b'l' as u16; HL_MAX + 1], "t");
        assert_eq!(t.starts, vec![0]);
    }

    #[test] fn css_selectors_and_html_blocks() {
        let mut lx = Lexers::new();
        def(&mut lx, "css", r"(?<prop>[a-z-]+(?=:))", false);
        let t = full(&lx, &u("a { b: c }"), "css");
        // "a " is a selector; "{", " ", ": c " and "}" are plain parts, as `split(/([{}])/)` cuts them
        assert_eq!(t.starts, vec![0, 2, 3, 4, 5, 9]);
        assert_eq!(kinds(&t), vec![Some("tag"), None, None, Some("prop"), None, None]);
        def(&mut lx, "html", r"(?<tagblock><\/?[a-z]+[^>]*>)", false);
        def(&mut lx, "html_tag", r"(?<tag>^<[!/]?[\w:-]+|\/?>$)", false);
        def(&mut lx, "html_embedded", r"<!--[\s\S]*?(?:-->|$)|(<(style|script)\b[^>]*>)([\s\S]*?)(?=<\/\2\s*>|$)", false);
        def(&mut lx, "js", r"(?<kw>\blet\b)", true);
        let t = full(&lx, &u("<p><script>let</script>"), "html");
        assert_eq!(kinds(&t), vec![Some("tag"), Some("tag"), Some("tag"), Some("tag"), Some("kw"), Some("tag"), Some("tag")]);
        assert_eq!(t.starts, vec![0, 2, 3, 10, 11, 14, 22]);
    }

    #[test] fn relex_matches_full() {
        let lx = t_lexers();
        let texts = ["let a", "let ab", "\"let\nif\"", "if\nlet\n\"x", "", "let a\nif b\nlet"];
        for before in texts { for after in texts {
            let mut cache = None;
            tokens(&mut cache, &lx, u(before), "t", false);
            let got = tokens(&mut cache, &lx, u(after), "t", false).0.clone();
            assert_eq!(got, full(&lx, &u(after), "t"), "{before:?} -> {after:?}");
        } }
    }

    #[test] fn relex_settles_early() {
        let lx = t_lexers();
        let before: String = (0..2000).map(|i| format!("let x{i} = \"s\"\n")).collect();
        let mut after = before.clone();
        let at = before.match_indices('\n').nth(999).unwrap().0;
        after.insert(at, 'z');
        let mut cache = None;
        tokens(&mut cache, &lx, u(&before), "t", false);
        RELEXED.with(|c| c.set(0));
        let got = tokens(&mut cache, &lx, u(&after), "t", false).0.clone();
        assert_eq!(got, full(&lx, &u(&after), "t"));
        assert!(RELEXED.with(|c| c.get()) < 50);
    }

    #[test] fn big_html_shifts_until_exact() {
        let mut lx = Lexers::new();
        def(&mut lx, "h", r"(?<kw>\blet\b)", false);
        let before = "let a\n".repeat(HL_EXACT_MAX / 6 + 10);
        let mut after = before.clone();
        after.insert(3, 'z'); // "letz a": the first token is no longer a keyword, but shifting keeps it
        let mut cache = None;
        let old = tokens(&mut cache, &lx, u(&before), "h", false).0.clone();
        let shifted = tokens(&mut cache, &lx, u(&after), "h", false).0.clone();
        assert!(!cache.as_ref().unwrap().exact);
        // as shiftToks: tokens up to the edit kept, the next one starts just after it, the rest move by one
        assert_eq!(&shifted.starts[..4], &[0, 3, 4, old.starts[2] + 1]);
        let exact = tokens(&mut cache, &lx, u(&after), "h", true).0.clone();
        assert_eq!(exact, full(&lx, &u(&after), "h"));
    }

    #[test] fn window_covers_lines() {
        let lx = t_lexers();
        let text = u("a\nlet\nb");
        let t = full(&lx, &text, "t");
        assert_eq!(t.starts, vec![0, 2, 5]);
        assert_eq!(window(&t, &text, 1, 1).0, vec![2, 5]);
        assert_eq!(window(&t, &text, 0, 1).0, vec![0]);
        assert_eq!(window(&t, &text, 2, 5).0, vec![5]);
        assert!(window(&t, &text, 9, 1).0.is_empty());
    }
}
