//! Keeping two or more PCs in step through a folder they can all reach.
//!
//! Nothing runs on a server. Every PC writes one file, only its own, holding
//! everything it knows and when each thing last changed. Reading the others'
//! files and keeping the newest of each is the whole of it, so a folder that is
//! copied late, or two PCs syncing at once, cannot damage anything.
//!
//! `merge` decides which side of a change wins, `library` is what those changes
//! are in Orbit's database, and `saves` moves the games' own save files.

pub mod library;
mod place;
pub mod merge;
pub mod saves;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::db::{epoch_millis, Db};
use crate::store::{read_json, write_json};
use merge::Entries;
pub use place::Place;

/// The folder inside the one the player chose.
const FOLDER: &str = "Orbit sync";
const FORMAT: u32 = 1;

/// One PC, as the others see it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub os: String,
}

/// What one PC writes for the others to read.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Shared {
    format: u32,
    device: Device,
    synced_at: i64,
    entries: Entries,
}

/// What this PC remembers between syncs, in `sync.json`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Memory {
    pub device: Device,
    /// Everything as it stood after the last sync. What differs from it now is
    /// what was changed on this PC since.
    pub entries: Entries,
    pub names: library::Names,
    pub saves: BTreeMap<String, saves::Agreed>,
    /// Set once the library has been copied aside, before the first change.
    pub kept_copy: bool,
}

/// Which kinds of things travel.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Travels {
    pub games: bool,
    pub sessions: bool,
    pub ratings: bool,
    pub journal: bool,
    pub lists: bool,
    pub settings: bool,
}

impl Travels {
    /// Whether this entry is one the player lets travel.
    fn takes(&self, path: &str) -> bool {
        match path.split_once('/') {
            Some(("s", _)) => self.sessions,
            Some(("l" | "p", _)) => self.journal,
            Some(("o", _)) => self.settings,
            Some(("v", _)) => self.lists,
            Some(("g", rest)) => match rest.rsplit_once('/').map(|(_, field)| field) {
                Some("about") => true,
                Some("manual") => self.sessions,
                Some("rating" | "review" | "favorite") => self.ratings,
                Some("run") => self.journal,
                _ => self.lists,
            },
            _ => false,
        }
    }
}

/// The parts only the front end knows: settings, and which lists a game is on.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Extras {
    /// Settings that travel, by name.
    pub settings: BTreeMap<String, Value>,
    /// Saved views and anything else that belongs to the lists.
    pub views: BTreeMap<String, Value>,
    /// Game id, then list, then `on` or `off`.
    pub lists: BTreeMap<String, BTreeMap<String, String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Seen {
    #[serde(flatten)]
    pub device: Device,
    pub synced_at: i64,
    pub here: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub devices: Vec<Seen>,
    pub brought: library::Brought,
    /// Only what the front end has to change.
    pub extras: Extras,
}

/// This PC, given a name the first time it is asked for.
fn this_device(memory: &mut Memory, name: &str) {
    if memory.device.id.is_empty() {
        let made = merge::fingerprint(&[&epoch_millis().to_le_bytes(), &std::process::id().to_le_bytes(), host_name().as_bytes()]);
        memory.device.id = format!("{made:016x}");
    }
    memory.device.os = if cfg!(windows) { "Windows" } else { "Linux" }.into();
    let name = name.trim();
    memory.device.name = if name.is_empty() { host_name() } else { name.chars().take(40).collect() };
}

pub fn host_name() -> String {
    std::env::var("COMPUTERNAME")
        .ok()
        .or_else(|| std::fs::read_to_string("/etc/hostname").ok())
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "This PC".into())
}

fn memory_file(data: &Path) -> PathBuf {
    data.join("sync.json")
}

pub fn remembered(data: &Path) -> Memory {
    read_json(&memory_file(data)).unwrap_or_default()
}

/// Meet the others as if for the first time, such as after choosing a new place.
pub fn start_over(data: &Path) -> Result<(), String> {
    let mut memory = remembered(data);
    memory.entries.clear();
    memory.saves.clear();
    memory.names.welcome_back();
    write_json(&memory_file(data), &memory)
}

/// Read the other PCs, keep the newest of everything, and write down our own.
pub fn library(data: &Path, db: &Db, place: &Path, name: &str, travels: Travels, extras: &Extras) -> Result<Outcome, String> {
    if !place.is_dir() {
        return Err(format!("{} cannot be reached. Is the drive or the cloud folder there?", place.display()));
    }
    let mut memory = remembered(data);
    this_device(&mut memory, name);
    let pcs = place.join(FOLDER).join("pcs");
    std::fs::create_dir_all(&pcs).map_err(|e| format!("{}: {e}", pcs.display()))?;
    let others = read_others(&pcs, &memory.device.id)?;

    if !memory.kept_copy && !others.is_empty() {
        db.copy_to(&data.join("library-before-sync.db"))?;
        memory.kept_copy = true;
    }

    let now = epoch_millis();
    let mut shelf = library::Shelf::read(db, &mut memory.names, extras, others.is_empty())?;
    let mut entries = merge::noticed(&memory.entries, shelf.entries(travels), &shelf, now);
    entries.retain(|path, _| travels.takes(path));
    for other in &others {
        let theirs = shelf.in_our_words(&other.entries, &mut memory.names);
        let wanted = theirs.into_iter().filter(|(path, _)| travels.takes(path)).collect();
        merge::take(&mut entries, wanted, &memory.entries, &other.device.name, now);
    }
    let (brought, extras) = shelf.apply(db, &entries, travels, &mut memory.names)?;

    // Our own file last: until it is there, the others simply know less.
    memory.entries = entries;
    let shared = Shared { format: FORMAT, device: memory.device.clone(), synced_at: now, entries: memory.entries.clone() };
    write_json(&memory_file(data), &memory)?;
    write_json(&pcs.join(format!("{}.json", memory.device.id)), &shared)?;

    let mut devices = vec![Seen { device: memory.device, synced_at: now, here: true }];
    devices.extend(others.into_iter().map(|other| Seen { device: other.device, synced_at: other.synced_at, here: false }));
    Ok(Outcome { devices, brought, extras })
}

/// The files of the other PCs. One that is half copied is left for next time.
fn read_others(pcs: &Path, own: &str) -> Result<Vec<Shared>, String> {
    let entries = std::fs::read_dir(pcs).map_err(|e| format!("{}: {e}", pcs.display()))?;
    let mut others: Vec<Shared> = Vec::new();
    for path in entries.flatten().map(|entry| entry.path()) {
        if path.extension().is_none_or(|ext| ext != "json") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else { continue };
        match serde_json::from_str::<Shared>(&text) {
            Ok(shared) if shared.device.id == own => {}
            Ok(shared) if shared.format > FORMAT => {
                return Err(format!("{} has a newer Orbit. Update this one before syncing.", shared.device.name));
            }
            Ok(shared) => others.push(shared),
            Err(error) => log::warn!("{} could not be read yet: {error}", path.display()),
        }
    }
    others.sort_by(|a, b| a.device.id.cmp(&b.device.id));
    Ok(others)
}

/// Bring the games' saves in step, one after the other.
///
/// What was agreed is only written down once the shared copy has arrived where
/// the others can see it, so one that did not go out is sent again.
pub fn all_saves(data: &Path, place: &Place, games: &[saves::SavedGame], backups: Option<&str>, keep: Option<saves::Keep>) -> Result<Vec<(String, saves::Moved)>, String> {
    let shared = place.folder(data);
    if !shared.is_dir() {
        return Err(format!("{} cannot be reached.", shared.display()));
    }
    let mut memory = remembered(data);
    if memory.device.id.is_empty() {
        return Err("Sync the library first.".into());
    }
    let places = saves::Places { data, shared: &shared, backups };
    let mut results = Vec::new();
    for game in games {
        let before = memory.saves.get(&game.id).cloned();
        let mut moved = saves::sync(&places, &mut memory, game, keep);
        if moved == saves::Moved::Sent {
            if let Err(reason) = place.send(data, &saves::own_shelf(&memory, game)) {
                match before {
                    Some(before) => memory.saves.insert(game.id.clone(), before),
                    None => memory.saves.remove(&game.id),
                };
                moved = saves::Moved::Failed { reason };
            }
        }
        write_json(&memory_file(data), &memory)?;
        results.push((game.id.clone(), moved));
    }
    Ok(results)
}

/// Send this PC's own list to where the others can read it.
pub fn send(data: &Path, place: &Place) -> Result<(), String> {
    place.send(data, &Path::new("pcs").join(format!("{}.json", remembered(data).device.id)))
}

/// Take a PC off the list, such as one that was sold. What it brought stays.
pub fn forget(data: &Path, place: &Place, device: &str) -> Result<(), String> {
    if device.is_empty() || !device.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("That is not one of the PCs.".into());
    }
    let name = Path::new("pcs").join(format!("{device}.json"));
    place.remove_file(data, &name)?;
    let file = place.folder(data).join(FOLDER).join(name);
    std::fs::remove_file(&file).map_err(|e| format!("{}: {e}", file.display()))
}

#[cfg(test)]
mod tests;
