//! Which side of a change wins. Nothing here knows what the changes mean.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// One thing and when it last changed, in milliseconds. A null value is one
/// that was removed, or put back to nothing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Entry(pub i64, pub Value);

pub type Entries = BTreeMap<String, Entry>;

/// What the merge has to ask about this PC.
pub trait Here {
    /// When something that has never been synced was last touched.
    fn since(&self, path: &str) -> i64;
    /// Whether something that is missing was removed by the player, rather than
    /// never having been here. `before` is what it was.
    fn removed(&self, path: &str, before: &Value) -> bool;
}

/// Bring what was remembered up to date with what is here now.
pub fn noticed(remembered: &Entries, here: BTreeMap<String, Value>, about: &impl Here, now: i64) -> Entries {
    let mut entries = remembered.clone();
    let paths: BTreeSet<&String> = remembered.keys().chain(here.keys()).collect();
    for path in paths {
        let before = remembered.get(path);
        let value = match here.get(path) {
            Some(value) => value.clone(),
            None if before.is_some_and(|entry| about.removed(path, &entry.1)) => Value::Null,
            None => continue,
        };
        match before {
            Some(entry) if entry.1 == value => {}
            // A clock that was set back must not lose to what it wrote before.
            Some(entry) => {
                entries.insert(path.clone(), Entry(now.max(entry.0 + 1), value));
            }
            None => {
                entries.insert(path.clone(), Entry(about.since(path).min(now), value));
            }
        }
    }
    entries
}

/// Keep the newer of ours and theirs, thing by thing.
///
/// Words and achievements are the exception. When both PCs wrote something since
/// they last met, both texts are kept, and so is every achievement marked.
pub fn take(ours: &mut Entries, theirs: Entries, remembered: &Entries, from: &str, now: i64) {
    for (path, theirs) in theirs {
        let Some(mine) = ours.get(&path) else {
            ours.insert(path, theirs);
            continue;
        };
        if mine.1 == theirs.1 {
            if theirs.0 > mine.0 {
                ours.insert(path, theirs);
            }
            continue;
        }
        let changed_here = remembered.get(&path) != Some(mine);
        let changed_there = remembered.get(&path) != Some(&theirs);
        if changed_here && changed_there {
            if let Some(both) = both_sides(&path, mine, &theirs, from) {
                let at = now.max(mine.0 + 1).max(theirs.0 + 1);
                ours.insert(path, Entry(at, both));
                continue;
            }
        }
        if wins(&theirs, mine) {
            ours.insert(path, theirs);
        }
    }
}

/// The later change wins. Two at the same moment are settled by what they say,
/// so every PC settles them the same way.
fn wins(a: &Entry, b: &Entry) -> bool {
    a.0 > b.0 || (a.0 == b.0 && a.1.to_string() > b.1.to_string())
}

fn both_sides(path: &str, mine: &Entry, theirs: &Entry, from: &str) -> Option<Value> {
    if path.ends_with("/review") {
        return join(mine.1.as_str()?, theirs.1.as_str()?, from).map(Value::String);
    }
    if path.ends_with("/achievements") {
        let mut list = if wins(theirs, mine) { theirs.1.clone() } else { mine.1.clone() };
        let marked: Vec<&Value> = [mine, theirs].iter().filter_map(|entry| entry.1.as_array()).flatten().filter(|one| one["unlocked"] == true).collect();
        for one in list.as_array_mut()? {
            if let Some(other) = marked.iter().find(|other| other["id"] == one["id"]) {
                *one = (*other).clone();
            }
        }
        return Some(list);
    }
    if !path.starts_with("p/") {
        return None;
    }
    // A playthrough is several things at once. Only its notes are words.
    let text = |entry: &Entry| entry.1.get("notes").and_then(Value::as_str).map(str::to_string);
    let notes = join(&text(mine)?, &text(theirs)?, from)?;
    let mut newer = if wins(theirs, mine) { theirs.1.clone() } else { mine.1.clone() };
    newer["notes"] = Value::String(notes);
    Some(newer)
}

/// Both texts, or nothing when one already says all of it.
fn join(mine: &str, theirs: &str, from: &str) -> Option<String> {
    let (mine, theirs) = (mine.trim(), theirs.trim());
    if mine.is_empty() || theirs.is_empty() || mine == theirs {
        return None;
    }
    if mine.contains(theirs) {
        return Some(mine.into());
    }
    if theirs.contains(mine) {
        return Some(theirs.into());
    }
    Some(format!("{mine}\n\nFrom {from}:\n\n{theirs}"))
}

/// A short, steady number for some bytes. FNV-1a, because Rust's own hasher
/// may change between versions and two PCs have to agree.
pub fn fingerprint(parts: &[&[u8]]) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325u64;
    for part in parts {
        // The length goes in too, so moving a byte from one part to the next
        // is a different answer.
        for byte in (part.len() as u64).to_le_bytes().iter().chain(part.iter()) {
            hash = (hash ^ u64::from(*byte)).wrapping_mul(0x0100_0000_01b3);
        }
    }
    hash
}
