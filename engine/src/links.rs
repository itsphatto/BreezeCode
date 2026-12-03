//! The second brain's links (secondbrain.ts buildLinks), worked out here, off Electron's main thread, because
//! comparing every memory with every other grows with the square of their number. The page side reads each memory's words and files (the
//! same JavaScript regexes as before); this side only compares them, so the links are the same either way.
//!
//! A memory links to a file node it names (weight 1), and to another memory that names a file it names (0.8) or
//! shares at least two words with a word-set Jaccard of at least `min_jaccard` (Jaccard × 0.7). Each node keeps its
//! `max_per_node` strongest; a link stays when either end kept it. Links come out in the order the JavaScript made them.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct Mem { pub id: String, pub words: Vec<String>, pub files: Vec<String> }

#[derive(Serialize, Debug, PartialEq)]
pub struct Link { pub a: String, pub b: String, pub w: f64 }

/// Ids to small numbers, in the order they were first seen.
#[derive(Default)]
struct Names { ids: Vec<String>, at: HashMap<String, usize> }

impl Names {
    fn of(&mut self, s: &str) -> usize {
        if let Some(&i) = self.at.get(s) { return i; }
        self.ids.push(s.to_string());
        self.at.insert(s.to_string(), self.ids.len() - 1);
        self.ids.len() - 1
    }
}

/// How many items two sorted lists share.
fn shared(a: &[u32], b: &[u32]) -> usize {
    let (mut i, mut j, mut n) = (0, 0, 0);
    while i < a.len() && j < b.len() {
        match a[i].cmp(&b[j]) {
            std::cmp::Ordering::Less => i += 1,
            std::cmp::Ordering::Greater => j += 1,
            std::cmp::Ordering::Equal => { n += 1; i += 1; j += 1; }
        }
    }
    n
}

/// A sorted, de-duplicated list of word numbers.
fn numbered(words: &[String], dict: &mut HashMap<String, u32>) -> Vec<u32> {
    let mut v: Vec<u32> = words.iter().map(|w| {
        let next = dict.len() as u32;
        *dict.entry(w.clone()).or_insert(next)
    }).collect();
    v.sort_unstable();
    v.dedup();
    v
}

/// JavaScript's `+w.toFixed(3)`.
fn round3(w: f64) -> f64 { format!("{w:.3}").parse().unwrap_or(w) }

/// `file_ids`: each file node's text, lower case, and its id. `max_per_node`: None for no limit.
pub fn build_links(mems: &[Mem], file_ids: &[(String, String)], max_per_node: Option<usize>, min_jaccard: f64) -> Vec<Link> {
    let file_id: HashMap<&str, &str> = file_ids.iter().map(|(t, id)| (t.as_str(), id.as_str())).collect();
    let mut dict = HashMap::new();
    let words: Vec<Vec<u32>> = mems.iter().map(|m| numbered(&m.words, &mut dict)).collect();
    let mut fdict = HashMap::new();
    let files: Vec<Vec<u32>> = mems.iter().map(|m| numbered(&m.files, &mut fdict)).collect();

    let mut names = Names::default();
    let mut order: Vec<usize> = Vec::new();                 // the nodes with candidates, in first-offer order
    let mut cands: HashMap<usize, Vec<(usize, f64)>> = HashMap::new();
    let mut offer = |a: usize, b: usize, w: f64| {
        cands.entry(a).or_insert_with(|| { order.push(a); Vec::new() }).push((b, w));
    };
    let mem_ids: Vec<usize> = mems.iter().map(|m| names.of(&m.id)).collect();

    for (k, m) in mems.iter().enumerate() {
        let mut seen = HashSet::new();
        for f in &m.files {
            if !seen.insert(f.as_str()) { continue; }
            if let Some(id) = file_id.get(f.as_str()) {
                let fid = names.of(id);
                offer(mem_ids[k], fid, 1.0);
                offer(fid, mem_ids[k], 1.0);
            }
        }
    }
    for i in 0..mems.len() {
        for j in i + 1..mems.len() {
            let mut w = 0.0;
            if shared(&files[i], &files[j]) > 0 { w = 0.8; }
            if w == 0.0 && !words[i].is_empty() && !words[j].is_empty() {
                let s = shared(&words[i], &words[j]);
                let jac = s as f64 / (words[i].len() + words[j].len() - s) as f64;
                if s >= 2 && jac >= min_jaccard { w = jac * 0.7; }
            }
            if w != 0.0 { offer(mem_ids[i], mem_ids[j], w); offer(mem_ids[j], mem_ids[i], w); }
        }
    }

    let mut kept_keys = HashSet::new();
    let mut out = Vec::new();
    for id in order {
        let mut list = cands.remove(&id).unwrap_or_default();
        list.sort_by(|p, q| q.1.partial_cmp(&p.1).unwrap_or(std::cmp::Ordering::Equal));   // stable, like Array.sort
        for (other, w) in list.into_iter().take(max_per_node.unwrap_or(usize::MAX)) {
            let (x, y) = (&names.ids[id], &names.ids[other]);
            let (a, b) = if x < y { (x, y) } else { (y, x) };
            if kept_keys.insert((a.clone(), b.clone())) { out.push(Link { a: a.clone(), b: b.clone(), w: round3(w) }); }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem(id: &str, words: &[&str], files: &[&str]) -> Mem {
        Mem { id: id.into(), words: words.iter().map(|s| s.to_string()).collect(), files: files.iter().map(|s| s.to_string()).collect() }
    }

    #[test]
    fn links_files_shared_files_and_shared_words() {
        let mems = [
            mem("m1", &["engine", "rope", "journal"], &["doc.rs"]),
            mem("m2", &["unrelated"], &["doc.rs"]),
            mem("m3", &["engine", "rope", "journal", "crash"], &[]),
            mem("m4", &["engine"], &[]),
        ];
        let files = [("doc.rs".to_string(), "f1".to_string())];
        let links = build_links(&mems, &files, None, 0.25);
        assert_eq!(links, vec![
            Link { a: "f1".into(), b: "m1".into(), w: 1.0 },
            Link { a: "m1".into(), b: "m2".into(), w: 0.8 },
            Link { a: "m1".into(), b: "m3".into(), w: 0.525 },
            Link { a: "f1".into(), b: "m2".into(), w: 1.0 },
        ]);
    }

    #[test]
    fn one_shared_word_or_low_jaccard_is_no_link() {
        let mems = [mem("a", &["x", "y", "p", "q", "r", "s", "t", "u"], &[]), mem("b", &["x", "y", "k", "l", "m", "n", "o", "z"], &[])];
        assert!(build_links(&mems, &[], None, 0.25).is_empty());
        let mems = [mem("a", &["x", "q"], &[]), mem("b", &["x", "z"], &[])];
        assert!(build_links(&mems, &[], None, 0.25).is_empty());
    }

    #[test]
    fn each_node_keeps_its_strongest() {
        let mems = [mem("a", &[], &["f"]), mem("b", &[], &["f"]), mem("c", &[], &["f"])];
        let links = build_links(&mems, &[], Some(1), 0.25);
        // a keeps a|b, b keeps a|b, c keeps a|c.
        assert_eq!(links, vec![Link { a: "a".into(), b: "b".into(), w: 0.8 }, Link { a: "a".into(), b: "c".into(), w: 0.8 }]);
    }
}
