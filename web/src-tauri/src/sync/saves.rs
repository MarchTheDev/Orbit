//! The games' own save files, between PCs.
//!
//! Each PC keeps its latest saves in a folder of its own, with a note of what
//! they are. When only one side has changed since they last agreed, the other
//! one takes it. When both have, the player is asked. Whatever is about to be
//! replaced is backed up first, like any other backup in Orbit.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::merge::fingerprint;
use super::{Device, Memory, FOLDER};
use crate::db::epoch_millis;
use crate::saves::{self, Hints};

/// What this PC's saves and the shared ones were when they last agreed. They
/// can differ: files the other PC does not have are left where they are.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Agreed {
    here: String,
    shared: String,
}

/// The note beside a PC's copy of one game's saves.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Note {
    title: String,
    device: Device,
    at: i64,
    print: String,
}

/// A game whose saves travel.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedGame {
    pub id: String,
    pub title: String,
    pub publisher: Option<String>,
    pub dir: Option<String>,
    pub install_dir: Option<String>,
    pub prefix: Option<String>,
    pub steam_app_id: Option<u32>,
}

/// Which saves to keep when both PCs have new ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Keep {
    Here,
    There,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase", tag = "kind")]
pub enum Moved {
    /// Nothing to do, or nothing here to do it with.
    Same,
    Sent,
    Taken { from: String },
    /// Both changed. The times are when each was last written, in milliseconds.
    Both { from: String, here_at: i64, there_at: i64 },
    /// Another PC has saves, and Orbit cannot see where they go here.
    NoFolder { from: String },
    Failed { reason: String },
}

/// One game's own part of the shared folder, for sending just that.
pub fn own_shelf(memory: &Memory, game: &SavedGame) -> PathBuf {
    let shelf = shelf_name(memory.names.shared(&game.id).unwrap_or(&game.title));
    ["saves", &shelf, &memory.device.id].iter().collect()
}

pub struct Places<'a> {
    pub data: &'a Path,
    pub shared: &'a Path,
    pub backups: Option<&'a str>,
}

/// Bring one game's saves in step.
pub fn sync(places: &Places<'_>, memory: &mut Memory, game: &SavedGame, keep: Option<Keep>) -> Moved {
    match step(places, memory, game, keep) {
        Ok(moved) => moved,
        Err(reason) => Moved::Failed { reason },
    }
}

fn step(places: &Places<'_>, memory: &mut Memory, game: &SavedGame, keep: Option<Keep>) -> Result<Moved, String> {
    let shelf = places.shared.join(FOLDER).join("saves").join(shelf_name(memory.names.shared(&game.id).unwrap_or(&game.title)));
    let newest = newest_note(&shelf);
    let hints = Hints { install_dir: game.install_dir.as_deref(), prefix: game.prefix.as_deref(), steam_app_id: game.steam_app_id };
    let dir = game.dir.as_deref().filter(|dir| !dir.trim().is_empty()).map(PathBuf::from).or_else(|| saves::detect(&game.title, &hints));
    let Some(dir) = dir else {
        return Ok(match newest {
            Some(note) if note.device.id != memory.device.id => Moved::NoFolder { from: note.device.name },
            _ => Moved::Same,
        });
    };

    let here = print_of(&dir)?;
    let agreed = memory.saves.get(&game.id).cloned().unwrap_or_default();
    let changed_here = here.is_some() && here.as_deref() != Some(agreed.here.as_str());
    let theirs = newest.filter(|note| note.print != agreed.shared && here.as_deref() != Some(note.print.as_str()));

    let take = match (&theirs, keep) {
        (None, _) if !changed_here => return Ok(Moved::Same),
        (None, _) | (Some(_), Some(Keep::Here)) => false,
        (Some(note), None) if changed_here => {
            return Ok(Moved::Both { from: note.device.name.clone(), here_at: written_at(&dir), there_at: note.at });
        }
        (Some(_), _) => true,
    };

    let result = match theirs {
        Some(note) => {
            let copy = shelf.join(&note.device.id).join("files");
            if print_of(&copy)?.as_deref() != Some(note.print.as_str()) {
                // The cloud's own program has not brought all of it yet.
                return Ok(Moved::Same);
            }
            if take {
                if here.is_some() {
                    let own = dir.to_string_lossy();
                    saves::backup(places.data, &game.id, &game.title, Some(&own), &hints, game.publisher.as_deref(), places.backups)?;
                }
                fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
                saves::put_back(&copy, &dir)?;
                memory.saves.insert(game.id.clone(), Agreed { here: print_of(&dir)?.unwrap_or_default(), shared: note.print });
                return Ok(Moved::Taken { from: note.device.name });
            }
            // Ours stays, so theirs goes with the other backups.
            let theirs = copy.to_string_lossy();
            saves::backup(places.data, &game.id, &game.title, Some(&theirs), &hints, game.publisher.as_deref(), places.backups)?;
            Moved::Sent
        }
        None => Moved::Sent,
    };
    let Some(print) = here else { return Ok(Moved::Same) };
    send(&shelf, &memory.device, game, &dir, &print)?;
    memory.saves.insert(game.id.clone(), Agreed { here: print.clone(), shared: print });
    Ok(result)
}

/// Put our saves on the shared shelf. The note goes last, so nobody reads a
/// folder that is still being filled.
fn send(shelf: &Path, device: &Device, game: &SavedGame, dir: &Path, print: &str) -> Result<(), String> {
    let own = shelf.join(&device.id);
    let note = own.join("note.json");
    let _ = fs::remove_file(&note);
    saves::keep_downloaded(dir, &own.join("files"))?;
    crate::store::write_json(&note, &Note { title: game.title.clone(), device: device.clone(), at: epoch_millis(), print: print.into() })
}

fn newest_note(shelf: &Path) -> Option<Note> {
    fs::read_dir(shelf)
        .ok()?
        .flatten()
        .filter_map(|entry| serde_json::from_str::<Note>(&fs::read_to_string(entry.path().join("note.json")).ok()?).ok())
        .max_by_key(|note| note.at)
}

/// The same folder name for the same game on every PC and every file system.
fn shelf_name(title: &str) -> String {
    let short: String = title.chars().filter(|c| c.is_ascii_alphanumeric() || *c == ' ').take(48).collect();
    let print = fingerprint(&[title.trim().to_lowercase().as_bytes()]);
    format!("{} {:08x}", short.trim(), print as u32).trim().to_string()
}

/// A number for everything in a folder, or nothing when it has no files.
fn print_of(dir: &Path) -> Result<Option<String>, String> {
    let mut files = Vec::new();
    list(dir, dir, 0, &mut files);
    if files.is_empty() {
        return Ok(None);
    }
    files.sort();
    let mut print = 0u64;
    for (name, path) in files {
        let bytes = fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        print = fingerprint(&[&print.to_le_bytes(), name.as_bytes(), &bytes]);
    }
    Ok(Some(format!("{print:016x}")))
}

/// Files below a folder, by the path they have inside it. Links are left out,
/// and so is the note Orbit puts in its own backups.
fn list(root: &Path, dir: &Path, depth: usize, files: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let (path, Ok(kind)) = (entry.path(), entry.file_type()) else { continue };
        if kind.is_dir() && depth < 16 {
            list(root, &path, depth + 1, files);
        } else if kind.is_file() {
            let name = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
            files.push((name, path));
        }
    }
}

fn written_at(dir: &Path) -> i64 {
    let mut files = Vec::new();
    list(dir, dir, 0, &mut files);
    files
        .iter()
        .filter_map(|(_, path)| fs::metadata(path).ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|age| age.as_millis() as i64)
        .max()
        .unwrap_or(0)
}
