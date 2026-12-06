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

/// The memories in `list` (sorted) that come after memory `i`.
fn after(list: &[u32], i: usize) -> &[u32] { &list[list.partition_point(|&j| j as usize <= i)..] }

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
/// Away from a tie, rounding w × 1000 gives the same number (k / 1000 is the nearest double to the decimal k/1000);
/// near one, the exact decimal decides, as toFixed does.
fn round3(w: f64) -> f64 {
    let x = w * 1000.0;
    if (x.fract().abs() - 0.5).abs() > 1e-6 { return x.round() / 1000.0; }
    format!("{w:.3}").parse().unwrap_or(w)
}

/// `file_ids`: each file node's text, lower case, and its id. `max_per_node`: None for no limit.
pub fn build_links(mems: &[Mem], file_ids: &[(String, String)], max_per_node: Option<usize>, min_jaccard: f64) -> Vec<Link> {
    let file_id: HashMap<&str, &str> = file_ids.iter().map(|(t, id)| (t.as_str(), id.as_str())).collect();
    let mut dict = HashMap::new();
    let words: Vec<Vec<u32>> = mems.iter().map(|m| numbered(&m.words, &mut dict)).collect();
    let mut fdict = HashMap::new();
    let files: Vec<Vec<u32>> = mems.iter().map(|m| numbered(&m.files, &mut fdict)).collect();

    let mut names = Names::default();
    let mut order: Vec<usize> = Vec::new();                 // the nodes with candidates, in first-offer order
    let mut cands: Vec<Vec<(usize, f64)>> = Vec::new();    // by node number
    let mut offer = |a: usize, b: usize, w: f64| {
        if cands.len() <= a { cands.resize_with(a + 1, Vec::new); }
        if cands[a].is_empty() { order.push(a); }
        cands[a].push((b, w));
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
    // Which memories hold each word and each file. For each memory, only the later memories that share something with
    // it are counted, through these lists, instead of merging its words with every other memory's.
    let n = mems.len();
    let postings = |sets: &[Vec<u32>], len: usize| {
        let mut p: Vec<Vec<u32>> = vec![Vec::new(); len];
        for (k, set) in sets.iter().enumerate() { for &x in set { p[x as usize].push(k as u32); } }
        p
    };
    let (wpost, fpost) = (postings(&words, dict.len()), postings(&files, fdict.len()));
    let mut count = vec![0u32; n];       // words memory i shares with each later memory
    let mut same_file = vec![false; n];  // whether it shares a file with each later memory
    for i in 0..n {
        for &f in &files[i] { for &j in after(&fpost[f as usize], i) { same_file[j as usize] = true; } }
        for &t in &words[i] { for &j in after(&wpost[t as usize], i) { count[j as usize] += 1; } }
        for j in i + 1..n {
            let (s, f) = (count[j] as usize, same_file[j]);
            if s == 0 && !f { continue; }
            count[j] = 0;
            same_file[j] = false;
            let mut w = 0.0;
            if f { w = 0.8; } else {
                let jac = s as f64 / (words[i].len() + words[j].len() - s) as f64;
                if s >= 2 && jac >= min_jaccard { w = jac * 0.7; }
            }
            if w != 0.0 { offer(mem_ids[i], mem_ids[j], w); offer(mem_ids[j], mem_ids[i], w); }
        }
    }

    let mut kept_keys = HashSet::new();
    let mut out = Vec::new();
    for id in order {
        let mut list = std::mem::take(&mut cands[id]);
        list.sort_by(|p, q| q.1.partial_cmp(&p.1).unwrap_or(std::cmp::Ordering::Equal));   // stable, like Array.sort
        for (other, w) in list.into_iter().take(max_per_node.unwrap_or(usize::MAX)) {
            let (a, b) = if names.ids[id] < names.ids[other] { (id, other) } else { (other, id) };
            if kept_keys.insert((a, b)) { out.push(Link { a: names.ids[a].clone(), b: names.ids[b].clone(), w: round3(w) }); }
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
    fn round3_is_tofixed() {
        for k in 0..=100_000u32 {
            let w = k as f64 / 100_000.0 * 0.7;
            assert_eq!(round3(w), format!("{w:.3}").parse::<f64>().unwrap(), "{w}");
        }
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
