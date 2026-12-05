//! JavaScript regular expressions, as the agent's search_files runs them (`new RegExp(q)` or `new RegExp(q, 'i')`:
//! not unicode mode, no other flags), run with the regex crate so they find the same lines at the same columns.
//!
//! `JsRegex::new` turns a pattern JS accepts into a Rust one with the same meaning, or gives None when the pattern
//! uses something with no exact Rust equivalent: lookaround, backreferences, legacy octal escapes, `[]` and `[^]`,
//! characters at or past U+D800 (JS sees surrogate halves), and, without match case, any non-ASCII character
//! (JS and Rust fold case differently outside ASCII). The caller then runs the pattern in JS. The pattern is assumed
//! to compile in JS already; a pattern JS rejects may still be translated, and nothing promises what it does.
//!
//! What is rewritten: `\d \w \s \b` and `.` mean in Rust what they mean in JS (ASCII digits and word characters,
//! JS's whitespace list, ASCII word boundaries, any character but the four line terminators); `{` that isn't a
//! quantifier, and lone `]` and `}`, are literal; identity escapes (`\p`, `\a`) are the letter. Each line is searched
//! with every character past U+FFFF as two placeholder characters (JS sees two code units), and without match case
//! with U+212A KELVIN SIGN and U+017F LONG S as placeholders too (Rust's case folding pairs them with k and s, JS's
//! doesn't). The placeholder, U+FFFF, can't be named by any pattern this accepts, so only "anything but" parts match it,
//! as they match a surrogate half in JS. Its UTF-16 length is the same, so columns come out as JS counts them.

use std::borrow::Cow;

use regex::{Regex, RegexBuilder};

const DIGIT: &str = "0-9";
const WORD: &str = "0-9A-Za-z_";
/// JS's `\s`: WhiteSpace and LineTerminator.
const SPACE: &str = r"\t\n\x{0B}\x{0C}\r\x{20}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}";
/// JS's `.` without the s flag.
const DOT: &str = r"[^\n\r\x{2028}\x{2029}]";
const PLACEHOLDER: char = '\u{FFFF}';

pub struct JsRegex { re: Regex, fold: bool }

enum Atom { Char(u32), Set(&'static str, bool), Assert(&'static str) }

impl JsRegex {
    /// The pattern ready to run, or None when it can't be run the JS way here.
    pub fn new(pattern: &str, match_case: bool) -> Option<JsRegex> {
        let fold = !match_case;
        let body = translate(pattern, fold)?;
        let re = RegexBuilder::new(&body).case_insensitive(fold).build().ok()?;
        Some(JsRegex { re, fold })
    }

    /// The line as JS would see it, for this pattern (see the module notes). Same UTF-16 length.
    fn prepare<'a>(&self, line: &'a str) -> Cow<'a, str> {
        if line.is_ascii() { return Cow::Borrowed(line); }
        let odd = |c: char| c > '\u{FFFF}' || (self.fold && (c == '\u{212A}' || c == '\u{17F}'));
        if !line.chars().any(odd) { return Cow::Borrowed(line); }
        let mut out = String::with_capacity(line.len());
        for c in line.chars() {
            if c > '\u{FFFF}' { out.push(PLACEHOLDER); out.push(PLACEHOLDER); }
            else if odd(c) { out.push(PLACEHOLDER); }
            else { out.push(c); }
        }
        Cow::Owned(out)
    }

    /// The UTF-16 column of the first match in `line`, as `re.exec(line).index` gives it, or None.
    pub fn find(&self, line: &str) -> Option<usize> {
        let hay = self.prepare(line);
        let m = self.re.find(&hay)?;
        Some(if hay.is_ascii() { m.start() } else { hay[..m.start()].encode_utf16().count() })
    }
}

/// `\x{..}` for one character, safe anywhere in a Rust pattern, in a class or out.
fn hex(u: u32) -> String { format!(r"\x{{{u:X}}}") }

/// The escape after a backslash at `c[i]`, and the index after it.
fn escape(c: &[char], i: usize, in_class: bool) -> Option<(Atom, usize)> {
    let e = *c.get(i)?;
    let hex_at = |from: usize, n: usize| -> Option<u32> {
        let s: String = c.get(from..from + n)?.iter().collect();
        if s.chars().all(|d| d.is_ascii_hexdigit()) { u32::from_str_radix(&s, 16).ok() } else { None }
    };
    let atom = match e {
        'd' => Atom::Set(DIGIT, false), 'D' => Atom::Set(DIGIT, true),
        'w' => Atom::Set(WORD, false), 'W' => Atom::Set(WORD, true),
        's' => Atom::Set(SPACE, false), 'S' => Atom::Set(SPACE, true),
        'b' if in_class => Atom::Char(8),
        'b' => Atom::Assert(r"(?-u:\b)"),
        'B' if in_class => return None,
        'B' => Atom::Assert(r"(?-u:\B)"),
        't' => Atom::Char(9), 'n' => Atom::Char(10), 'v' => Atom::Char(11), 'f' => Atom::Char(12), 'r' => Atom::Char(13),
        '0' if !c.get(i + 1).is_some_and(char::is_ascii_digit) => Atom::Char(0),
        '0'..='9' | 'k' => return None, // backreferences and octal
        'x' => return Some((Atom::Char(hex_at(i + 1, 2)?), i + 3)),
        'u' => return Some((Atom::Char(hex_at(i + 1, 4)?), i + 5)),
        'c' => {
            let l = *c.get(i + 1)?;
            if !l.is_ascii_alphabetic() { return None; }
            return Some((Atom::Char(l as u32 % 32), i + 2));
        }
        _ => Atom::Char(e as u32), // an identity escape: the character itself
    };
    Some((atom, i + 1))
}

/// The end of a `{n}`, `{n,}` or `{n,m}` quantifier starting at `c[i]`, else None (the `{` is then a literal, as in JS).
fn quantifier(c: &[char], i: usize) -> Option<usize> {
    let mut k = i + 1;
    let digits = |k: &mut usize| { let s = *k; while c.get(*k).is_some_and(char::is_ascii_digit) { *k += 1; } *k > s };
    if !digits(&mut k) { return None; }
    if c.get(k) == Some(&',') { k += 1; digits(&mut k); }
    (c.get(k) == Some(&'}')).then_some(k)
}

fn translate(p: &str, fold: bool) -> Option<String> {
    let c: Vec<char> = p.chars().collect();
    let ok = |u: u32| u < 0xD800 && (!fold || u < 0x80);
    let mut out = String::new();
    let mut i = 0;
    while i < c.len() {
        let ch = c[i];
        match ch {
            '\\' => {
                let (atom, next) = escape(&c, i + 1, false)?;
                match atom {
                    Atom::Char(u) => { if !ok(u) { return None; } out.push_str(&hex(u)); }
                    Atom::Set(body, neg) => out.push_str(&format!("[{}{body}]", if neg { "^" } else { "" })),
                    Atom::Assert(a) => out.push_str(a),
                }
                i = next;
                continue;
            }
            '[' => {
                let (class, next) = class(&c, i + 1, &ok)?;
                out.push_str(&class);
                i = next;
                continue;
            }
            '(' if c.get(i + 1) == Some(&'?') => match c.get(i + 2) {
                Some(':') => { out.push_str("(?:"); i += 3; continue; }
                Some('<') => {
                    let end = i + 3 + c[i + 3..].iter().position(|&x| x == '>')?;
                    let name = &c[i + 3..end];
                    let first = name.first()?;
                    if !(first.is_ascii_alphabetic() || *first == '_') || !name.iter().all(|x| x.is_ascii_alphanumeric() || *x == '_') { return None; }
                    out.push_str("(?<");
                    out.extend(name);
                    out.push('>');
                    i = end + 1;
                    continue;
                }
                _ => return None, // lookaround, or a group Rust reads as flags
            },
            '{' => match quantifier(&c, i) {
                Some(end) => { out.extend(&c[i..=end]); i = end + 1; continue; }
                None => out.push_str(&hex('{' as u32)),
            },
            '.' => out.push_str(DOT),
            '(' | ')' | '|' | '^' | '$' | '*' | '+' | '?' => out.push(ch),
            _ => { if !ok(ch as u32) { return None; } out.push_str(&hex(ch as u32)); }
        }
        i += 1;
    }
    Some(out)
}

/// A JS character class whose body starts at `c[i]` (after the `[`), as a Rust class, and the index after its `]`.
/// `a-b` is a range when both ends are characters; next to `\d` and the like the `-` is a literal, as JS has it.
fn class(c: &[char], mut i: usize, ok: &dyn Fn(u32) -> bool) -> Option<(String, usize)> {
    enum Item { Ch(u32, bool), Set(String) } // Ch's flag: an unescaped `-`, which may join a range
    let neg = c.get(i) == Some(&'^');
    if neg { i += 1; }
    if c.get(i) == Some(&']') { return None; } // [] and [^]
    let mut items = Vec::new();
    loop {
        match *c.get(i)? {
            ']' => { i += 1; break; }
            '\\' => {
                let (atom, next) = escape(c, i + 1, true)?;
                items.push(match atom {
                    Atom::Char(u) => Item::Ch(u, false),
                    Atom::Set(body, false) => Item::Set(body.to_string()),
                    Atom::Set(body, true) => Item::Set(format!("[^{body}]")),
                    Atom::Assert(_) => return None,
                });
                i = next;
            }
            x => { items.push(Item::Ch(x as u32, x == '-')); i += 1; }
        }
    }
    let mut body = String::new();
    let lit = |body: &mut String, it: &Item| -> Option<()> {
        match it {
            Item::Ch(u, _) => { if !ok(*u) { return None; } body.push_str(&hex(*u)); }
            Item::Set(s) => body.push_str(s),
        }
        Some(())
    };
    let mut k = 0;
    while k < items.len() {
        if let (Some(Item::Ch(_, true)), Some(b)) = (items.get(k + 1), items.get(k + 2)) {
            match (&items[k], b) {
                (Item::Ch(a, _), Item::Ch(z, _)) => {
                    if !ok(*a) || !ok(*z) || a > z { return None; }
                    body.push_str(&format!("{}-{}", hex(*a), hex(*z)));
                }
                (a, b) => { lit(&mut body, a)?; body.push_str(&hex('-' as u32)); lit(&mut body, b)?; }
            }
            k += 3;
        } else {
            lit(&mut body, &items[k])?;
            k += 1;
        }
    }
    Some((format!("[{}{body}]", if neg { "^" } else { "" }), i))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn find(p: &str, match_case: bool, line: &str) -> Option<usize> { JsRegex::new(p, match_case).expect(p).find(line) }

    #[test] fn jsregex_runs_common_patterns_like_js() {
        assert_eq!(find(r"function\s+\w+", false, "x = function  go() {}"), Some(4));
        assert_eq!(find(r"foo|bar", false, "a BAR"), Some(2));
        assert_eq!(find(r"^\s*import", true, "  import x"), Some(0));
        assert_eq!(find(r"end$", true, "the end"), Some(4));
        assert_eq!(find(r"a{2,3}", true, "caaab"), Some(1));
        assert_eq!(find(r"(?<name>x+)y", true, "zxxy"), Some(1));
        assert_eq!(find(r"[a-c]+?d", false, "--ABd"), Some(2));
        assert_eq!(find(r"\bis\b", true, "this is"), Some(5));
        assert_eq!(find(r"x", true, "😀x"), Some(2)); // the column counts UTF-16 units
    }
    #[test] fn jsregex_keeps_js_meanings_where_rust_differs() {
        assert_eq!(find(r"\d", true, "٣ 3"), Some(2));        // \d is ASCII only
        assert_eq!(find(r"\w+", true, "é_a"), Some(1));        // so is \w
        assert_eq!(find(r"\bb", true, "éb"), Some(1));         // and \b: é is not a word character
        assert_eq!(find(r"a.b", true, "a\rb"), None);          // . skips \r, \u2028, \u2029
        assert_eq!(find(r"a.b", true, "a\u{2028}b"), None);
        assert_eq!(find(r"\s", true, "x\u{FEFF}"), Some(1));   // JS's \s has U+FEFF
        assert_eq!(find(r"\s", true, "x\u{85}"), None);        // and not U+0085
        assert_eq!(find(r"a.b", true, "a😀b"), None);          // an emoji is two units to JS
        assert_eq!(find(r"a..b", true, "a😀b"), Some(0));
        assert_eq!(find(r"k", false, "\u{212A}"), None);       // JS doesn't fold the Kelvin sign to k
        assert_eq!(find(r"[^s]", false, "\u{17F}"), Some(0));  // nor long s to s
        assert_eq!(find(r"a{", true, "a{"), Some(0));          // a { that isn't a quantifier is literal
        assert_eq!(find(r"x{1,a}", true, "x{1,a}"), Some(0));
        assert_eq!(find(r"]}", true, "]}"), Some(0));
        assert_eq!(find(r"\p{L}", true, "p{L}"), Some(0));     // an identity escape, not a Unicode class
        assert_eq!(find(r"[\d-z]", true, "-"), Some(0));       // - next to \d is a literal
        assert_eq!(find(r"[--0]", true, "/"), Some(0));        // a range from - to 0
        assert_eq!(find(r"[a&&b]", true, "&"), Some(0));       // no Rust class operators
        assert_eq!(find(r"[[]", true, "["), Some(0));          // no nested classes
        assert_eq!(find(r"\cJ\x41\u0042\0", true, "\nAB\0"), Some(0));
        assert_eq!(find(r"[\b]", true, "\u{8}"), Some(0));     // backspace in a class
        assert_eq!(find(r"[\W]", true, "é"), Some(0));
        assert_eq!(find(r"#x ~", true, "#x ~"), Some(0));
    }
    #[test] fn jsregex_refuses_what_it_cant_run_the_js_way() {
        for p in [r"(?=a)", r"(?!a)", r"(?<=a)b", r"(?<!a)b", r"(a)\1", r"\k<n>", r"(?i)a", r"(?P<n>a)", r"[]", r"[^]", r"\012",
                  r"\uD83D", "😀", r"[\u0000-\uFFFF]", r"[\B]"] {
            assert!(JsRegex::new(p, true).is_none(), "{p}");
        }
        assert!(JsRegex::new("é", true).is_some());
        assert!(JsRegex::new("é", false).is_none());   // non-ASCII without match case
        assert!(JsRegex::new("[a-é]", false).is_none());
    }
    #[test] fn jsregex_case_folding_stays_ascii() {
        // Without match case an ASCII pattern matches no non-ASCII BMP character JS wouldn't match.
        let re = JsRegex::new("[a-z]", false).unwrap();
        for u in 0x80..0xD800u32 {
            let c = char::from_u32(u).unwrap();
            assert_eq!(re.find(&c.to_string()), None, "U+{u:04X}");
        }
    }
}
