//! Saving a project's second brain (secondbrain.ts BrainStore): its links worked out (links.rs), then
//! <folder>/.breezecode/brain.json and brain.md written, each atomically. Done here so a brain of a thousand memories
//! doesn't hold Electron's main thread while its memories are compared, rendered and written. The files come out
//! byte for byte as secondbrain.ts writes them (#writeProject, brainMarkdown), which test/brainsave.test.js checks.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use serde::Serialize;
use serde_json::Value;

use crate::links::Link;

const ABOUT: &str = "Breeze Code's second brain for this project: memories (nodes) and how they connect (links). Written by Breeze Code; brain.md is the same as text.";
const MD_LINKS: usize = 3; // linked memories shown under each one in brain.md
const SECTIONS: [(&str, &str); 4] = [("decision", "Decisions"), ("task", "Open tasks"), ("fact", "Facts"), ("file", "Files")];

/// A weight as JSON.stringify writes it: 1, not 1.0.
fn js_number<S: serde::Serializer>(w: &f64, s: S) -> Result<S::Ok, S::Error> {
    if w.fract() == 0.0 && w.abs() < 1e15 { s.serialize_i64(*w as i64) } else { s.serialize_f64(*w) }
}
#[derive(Serialize)]
struct JsLink<'a> { a: &'a str, b: &'a str, #[serde(serialize_with = "js_number")] w: f64 }

#[derive(Serialize)]
struct BrainJson<'a> { version: u32, about: &'a str, nodes: &'a [Value], links: Vec<JsLink<'a>>, edges: &'a [(String, String)], read: &'a Value }

/// The links agents made (second_brain_remember), added after the found ones with weight 1: only between memories that
/// are there, and not again when the pair is already linked.
pub fn with_edges(nodes: &[Value], mut links: Vec<Link>, edges: &[(String, String)]) -> Vec<Link> {
    let ids: HashSet<&str> = nodes.iter().filter_map(|n| n.get("id")?.as_str()).collect();
    let mut have: HashSet<(String, String)> = links.iter().map(|l| (l.a.clone(), l.b.clone())).collect();
    for (a, b) in edges {
        if !ids.contains(a.as_str()) || !ids.contains(b.as_str()) || !have.insert((a.clone(), b.clone())) { continue; }
        links.push(Link { a: a.clone(), b: b.clone(), w: 1.0 });
    }
    links
}

/// JavaScript's `\s`.
fn js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
        | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}
/// `text.replace(/\s+/g, ' ')`.
fn one_line(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    for c in text.chars() {
        if js_space(c) { if !space { out.push(' '); } space = true; } else { out.push(c); space = false; }
    }
    out
}
/// `text.slice(0, n)`: n UTF-16 units. A character that would be cut in half is left out.
fn slice16(text: &str, n: usize) -> &str {
    let mut units = 0;
    for (i, c) in text.char_indices() {
        units += c.len_utf16();
        if units > n { return &text[..i]; }
    }
    text
}

fn str_of<'a>(n: &'a Value, key: &str) -> &'a str { n.get(key).and_then(Value::as_str).unwrap_or("") }
fn num_of(n: &Value, key: &str) -> f64 { n.get(key).and_then(Value::as_f64).unwrap_or(0.0) }

/// brain.md: memories by kind (most used first), each with its id and its strongest links (secondbrain.ts brainMarkdown).
pub fn markdown(nodes: &[Value], links: &[Link]) -> String {
    let by_id: HashMap<&str, &Value> = nodes.iter().map(|n| (str_of(n, "id"), n)).collect();
    // Each memory's strongest few links, kept the way brainMarkdown keeps them (the order of ties included).
    fn keep<'a>(top: &mut HashMap<&'a str, Vec<&'a Link>>, id: &'a str, l: &'a Link) {
        let list = top.entry(id).or_default();
        if list.len() < MD_LINKS { list.push(l); }
        else if l.w > list[list.len() - 1].w { let last = list.len() - 1; list[last] = l; }
        else { return; }
        list.sort_by(|p, q| q.w.partial_cmp(&p.w).unwrap_or(std::cmp::Ordering::Equal));
    }
    let mut top: HashMap<&str, Vec<&Link>> = HashMap::new();
    for l in links { keep(&mut top, &l.a, l); keep(&mut top, &l.b, l); }

    let mut out: Vec<String> = vec![
        "# Second brain".into(),
        String::new(),
        "What Breeze Code remembers about this project from earlier chats: facts, decisions and why, open tasks, and what files are for.".into(),
        "Each memory has an id in [brackets]; \"linked\" lists the memories it connects to. Breeze Code rewrites this file, so edits here are lost.".into(),
        "Agents: read this for context. With Breeze's tools, add memories with second_brain_remember instead of editing this file.".into(),
    ];
    if nodes.is_empty() { out.push(String::new()); out.push("_Nothing remembered yet._".into()); }
    for (kind, title) in SECTIONS {
        let mut list: Vec<&Value> = nodes.iter().filter(|n| str_of(n, "kind") == kind).collect();
        if list.is_empty() { continue; }
        // b.hits - a.hits || b.at - a.at, stable.
        list.sort_by(|a, b| {
            let d = num_of(b, "hits") - num_of(a, "hits");
            let d = if d != 0.0 && !d.is_nan() { d } else { num_of(b, "at") - num_of(a, "at") };
            d.partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal)
        });
        out.push(String::new());
        out.push(format!("## {title}"));
        out.push(String::new());
        for n in list {
            let id = str_of(n, "id");
            out.push(format!("- [{id}] {}", one_line(str_of(n, "text"))));
            for l in top.get(id).map(Vec::as_slice).unwrap_or(&[]) {
                let other = if l.a == id { &l.b } else { &l.a };
                if let Some(m) = by_id.get(other.as_str()) {
                    out.push(format!("  - linked: [{}] {}", str_of(m, "id"), slice16(&one_line(str_of(m, "text")), 120)));
                }
            }
        }
    }
    let mut md = out.join("\n");
    md.push('\n');
    md
}

/// Writes `dir`/brain.json and `dir`/brain.md. `links` already holds the agents' edges (with_edges).
pub fn save(dir: &Path, nodes: &[Value], links: &[Link], edges: &[(String, String)], read: &Value) -> Result<(), String> {
    let json = serde_json::to_string(&BrainJson {
        version: 1, about: ABOUT, nodes, edges, read,
        links: links.iter().map(|l| JsLink { a: &l.a, b: &l.b, w: l.w }).collect(),
    }).map_err(|e| e.to_string())?;
    crate::disk::write_atomic(&dir.join("brain.json"), false, std::iter::once(json.as_str()))?;
    let md = markdown(nodes, links);
    crate::disk::write_atomic(&dir.join("brain.md"), false, std::iter::once(md.as_str()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn link(a: &str, b: &str, w: f64) -> Link { Link { a: a.into(), b: b.into(), w } }

    #[test]
    fn markdown_lists_kinds_in_order_with_strongest_links() {
        let nodes = vec![
            json!({"id":"f1","kind":"file","text":"src/a.ts","at":1,"agent":"x","hits":1}),
            json!({"id":"m1","kind":"fact","text":"The  parser\nlives here","at":2,"agent":"x","hits":1}),
            json!({"id":"m2","kind":"fact","text":"Used most","at":1,"agent":"x","hits":4}),
            json!({"id":"d1","kind":"decision","text":"Chose ropes","at":3,"agent":"x","hits":1}),
        ];
        let links = vec![link("f1", "m1", 1.0), link("d1", "m1", 0.3), link("m1", "m2", 0.5)];
        let md = markdown(&nodes, &links);
        assert!(md.starts_with("# Second brain\n"));
        assert!(md.contains("## Decisions\n\n- [d1] Chose ropes\n  - linked: [m1] The parser lives here\n\n## Facts\n\n- [m2] Used most\n"));
        assert!(md.contains("- [m1] The parser lives here\n  - linked: [f1] src/a.ts\n  - linked: [m2] Used most\n  - linked: [d1] Chose ropes\n"));
        assert!(md.ends_with("## Files\n\n- [f1] src/a.ts\n  - linked: [m1] The parser lives here\n"));
        assert!(markdown(&[], &[]).ends_with("\n_Nothing remembered yet._\n"));
    }

    #[test]
    fn edges_join_only_present_unlinked_pairs() {
        let nodes = vec![json!({"id":"a"}), json!({"id":"b"}), json!({"id":"c"})];
        let edges = vec![("a".into(), "b".into()), ("a".into(), "c".into()), ("a".into(), "gone".into())];
        let links = with_edges(&nodes, vec![link("a", "b", 0.5)], &edges);
        assert_eq!(links, vec![link("a", "b", 0.5), link("a", "c", 1.0)]);
    }

    #[test]
    fn slices_count_utf16_units() {
        assert_eq!(slice16("ab😀c", 3), "ab");
        assert_eq!(slice16("ab😀c", 4), "ab😀");
        assert_eq!(one_line(" a\t\u{3000} b "), " a b ");
    }

    #[test]
    fn save_writes_both_files() {
        let dir = std::env::temp_dir().join(format!("breeze-brain-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let nodes = vec![json!({"id":"a","kind":"fact","text":"One","at":5,"agent":"x","hits":1})];
        save(&dir, &nodes, &[link("a", "a2", 1.0)], &[], &json!({})).unwrap();
        let j = std::fs::read_to_string(dir.join("brain.json")).unwrap();
        assert!(j.starts_with(r#"{"version":1,"about":"#));
        assert!(j.ends_with(r#""links":[{"a":"a","b":"a2","w":1}],"edges":[],"read":{}}"#));
        assert!(std::fs::read_to_string(dir.join("brain.md")).unwrap().contains("- [a] One\n"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
