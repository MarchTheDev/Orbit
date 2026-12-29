//! The library as a flat list of named things, and back again.
//!
//! | name                  | what it is                                    |
//! |-----------------------|-----------------------------------------------|
//! | `g/<game>/<field>`    | one thing about a game, such as its rating    |
//! | `s/<session>`         | a finished session                            |
//! | `p/<run>`             | a playthrough and its notes                   |
//! | `l/<entry>`           | a journal entry                               |
//! | `v/<name>`            | saved views                                   |
//! | `o/<name>`            | a setting                                     |
//!
//! Ids in the database belong to one PC, so a game is named after its title and
//! everything else after its game and the moment it happened.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::merge::{Entries, Entry, Here};
use super::{Extras, Travels};
use crate::db::Db;

/// Ids here, and the names they go by in every PC's file.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Names {
    games: BTreeMap<String, String>,
    sessions: BTreeMap<i64, Named>,
    logs: BTreeMap<i64, Named>,
    runs: BTreeMap<String, Named>,
    /// What another PC calls a game we have under a different name.
    aliases: BTreeMap<String, String>,
    /// Games that were here and were taken off. They do not come back.
    taken_off: BTreeSet<String>,
}

/// The name of something that belongs to a game, and that game's name.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Named(String, String);

impl Names {
    /// Let games that were taken off here come back, for a PC that starts over.
    pub fn welcome_back(&mut self) {
        self.taken_off.clear();
    }

    /// One name for a game that every PC arrives at, whatever each calls it.
    pub fn shared(&self, id: &str) -> Option<&str> {
        let own = self.games.get(id)?;
        let others = self.aliases.iter().filter(|(_, ours)| *ours == own).map(|(theirs, _)| theirs);
        others.chain([own]).min().map(String::as_str)
    }

    /// Drop games that are not here any more, and with them the names of what
    /// went along. Adding the game again then brings its history back.
    fn forget_missing(&mut self, present: &BTreeSet<String>) {
        let missing: Vec<String> = self.games.keys().filter(|id| !present.contains(*id)).cloned().collect();
        for id in missing {
            let Some(name) = self.games.remove(&id) else { continue };
            self.sessions.retain(|_, Named(_, game)| *game != name);
            self.logs.retain(|_, Named(_, game)| *game != name);
            self.runs.retain(|_, Named(_, game)| *game != name);
            self.taken_off.insert(name);
        }
    }
}

/// What a sync changed on this PC, for the line that says so.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct Brought {
    pub games: usize,
    pub sessions: usize,
    pub journal: usize,
    pub changes: usize,
}

struct Game {
    title: String,
    steam: Option<i64>,
    rom: Option<String>,
    updated_at: i64,
}

pub struct Shelf {
    games: HashMap<String, Game>,
    /// By the name that travels, back to the id here.
    ids: HashMap<String, String>,
    values: BTreeMap<String, Value>,
    /// When a session or an entry happened, for the ones never synced before.
    since: HashMap<String, i64>,
    known: BTreeSet<String>,
    /// No other PC has synced yet, so this one's settings are the ones to follow.
    first: bool,
}

/// A title without case, spaces or marks.
fn plain(title: &str) -> String {
    title.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

fn steam_id(launch: &Value, meta: &Value) -> Option<i64> {
    launch.get("appId").or_else(|| meta.get("steamAppId")).and_then(Value::as_i64).filter(|id| *id > 0)
}

fn rom_system(launch: &Value) -> Option<String> {
    (launch.get("kind")? == "rom").then(|| launch.get("system")?.as_str().map(str::to_string)).flatten()
}

/// The first of `name`, `name.2`, `name.3` that is not taken.
fn free(name: String, taken: impl Fn(&str) -> bool) -> String {
    if !taken(&name) {
        return name;
    }
    (2..).map(|n| format!("{name}.{n}")).find(|name| !taken(name)).unwrap_or(name)
}

fn sql(error: rusqlite::Error) -> String {
    format!("The library could not be synced: {error}")
}

const FIELDS: [&str; 7] = ["status", "favorite", "hidden", "rating", "review", "manual", "achievements"];

impl Shelf {
    pub fn read(db: &Db, names: &mut Names, extras: &Extras, first: bool) -> Result<Self, String> {
        let conn = db.lock()?;
        let mut shelf = Shelf { games: HashMap::new(), ids: HashMap::new(), values: BTreeMap::new(), since: HashMap::new(), known: BTreeSet::new(), first };
        shelf.read_games(&conn, names, extras).map_err(sql)?;
        shelf.read_runs(&conn, names).map_err(sql)?;
        shelf.read_sessions(&conn, names).map_err(sql)?;
        shelf.read_logs(&conn, names).map_err(sql)?;
        for (name, value) in &extras.settings {
            shelf.put(format!("o/{name}"), value.clone());
        }
        for (name, value) in &extras.views {
            shelf.put(format!("v/{name}"), value.clone());
        }
        // Everything that was here once and has a name. What is missing from the
        // values now was removed, unless its whole game was.
        shelf.known.extend(names.sessions.values().map(|Named(name, _)| format!("s/{name}")));
        shelf.known.extend(names.logs.values().map(|Named(name, _)| format!("l/{name}")));
        shelf.known.extend(names.runs.values().map(|Named(name, _)| format!("p/{name}")));
        Ok(shelf)
    }

    /// Nothing is not written down: a rating nobody gave has no say against one
    /// that somebody did.
    fn put(&mut self, path: String, value: Value) {
        let nothing = match &value {
            Value::Null => true,
            Value::Bool(on) => !on,
            Value::Number(number) => number.as_f64() == Some(0.0),
            Value::String(text) => text.trim().is_empty(),
            Value::Array(list) => list.is_empty(),
            Value::Object(fields) => fields.is_empty(),
        };
        if !nothing {
            self.values.insert(path, value);
        }
    }

    fn read_games(&mut self, conn: &Connection, names: &mut Names, extras: &Extras) -> rusqlite::Result<()> {
        let present = conn.prepare("SELECT id FROM games")?.query_map([], |row| row.get(0))?.collect::<Result<BTreeSet<String>, _>>()?;
        names.forget_missing(&present);
        let mut stmt = conn.prepare(
            "SELECT id, title, launch, meta, hltb, status, favorite, hidden, my_rating, review,
                    manual_play_secs, achievements, planned, hue, created_at, updated_at
               FROM games ORDER BY planned, created_at, id",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let value = |at: usize| -> rusqlite::Result<Value> {
                Ok(row.get::<_, Option<String>>(at)?.and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null))
            };
            let (launch, mut meta) = (value(2)?, value(3)?);
            let id: String = row.get(0)?;
            let game = Game {
                title: row.get(1)?,
                steam: steam_id(&launch, &meta),
                rom: rom_system(&launch),
                updated_at: row.get::<_, i64>(15)? * 1000,
            };
            let name = names.games.get(&id).cloned().unwrap_or_else(|| {
                let title = plain(&game.title);
                let title = if title.is_empty() { id.clone() } else { title };
                let name = match &game.rom {
                    Some(system) => format!("{system}:{title}"),
                    None => title,
                };
                free(name.replace('/', "-"), |name| names.games.values().any(|taken| taken == name))
            });
            names.games.insert(id.clone(), name.clone());
            names.taken_off.remove(&name);

            // A picture on this PC's disk means nothing on another one.
            if let Some(fields) = meta.as_object_mut() {
                fields.remove("proton");
                fields.retain(|_, value| !value.as_str().is_some_and(|text| text.starts_with("file:") || text.starts_with("asset:")));
            }
            let travels = matches!(launch.get("kind").and_then(Value::as_str), Some("steam" | "rom"));
            let about = json!({
                "title": game.title, "steam": game.steam, "launch": travels.then_some(launch), "meta": meta, "hltb": value(4)?,
                "planned": row.get::<_, i64>(12)? != 0, "hue": row.get::<_, i64>(13)?, "added": row.get::<_, i64>(14)?,
            });
            let at = |field: &str| format!("g/{name}/{field}");
            self.put(at("about"), about);
            // Every game starts in the backlog, so that is nothing to tell.
            self.put(at("status"), json!(row.get::<_, String>(5)?.replace("backlog", "")));
            self.put(at("favorite"), json!(row.get::<_, i64>(6)? != 0));
            self.put(at("hidden"), json!(row.get::<_, i64>(7)? != 0));
            self.put(at("rating"), json!(row.get::<_, i64>(8)?));
            self.put(at("review"), json!(row.get::<_, String>(9)?));
            self.put(at("manual"), json!(row.get::<_, i64>(10)?));
            self.put(at("achievements"), value(11)?);
            for (list, state) in extras.lists.get(&id).into_iter().flatten() {
                self.put(at(list), json!(state));
            }
            self.ids.insert(name.clone(), id);
            self.games.insert(name, game);
        }
        Ok(())
    }

    fn read_runs(&mut self, conn: &Connection, names: &mut Names) -> rusqlite::Result<()> {
        let mut stmt = conn.prepare("SELECT id, game_id, name, notes, position, created_at, current FROM playthroughs ORDER BY game_id, position, created_at")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let (id, game_id): (String, String) = (row.get(0)?, row.get(1)?);
            let Some(game) = names.games.get(&game_id).cloned() else { continue };
            // The run every game starts with is the same run on every PC.
            let name = names.runs.get(&id).map(|Named(name, _)| name.clone()).unwrap_or_else(|| {
                let first = format!("{game}@main");
                if names.runs.values().any(|Named(taken, _)| *taken == first) { format!("{game}@{id}") } else { first }
            });
            names.runs.insert(id, Named(name.clone(), game.clone()));
            let run = json!({ "game": game, "name": row.get::<_, String>(2)?, "notes": row.get::<_, String>(3)?, "position": row.get::<_, i64>(4)? });
            self.since.insert(format!("p/{name}"), row.get::<_, i64>(5)? * 1000);
            self.put(format!("p/{name}"), run);
            if row.get::<_, i64>(6)? != 0 {
                self.put(format!("g/{game}/run"), json!(name));
            }
        }
        Ok(())
    }

    fn read_sessions(&mut self, conn: &Connection, names: &mut Names) -> rusqlite::Result<()> {
        let mut stmt = conn.prepare(
            "SELECT id, game_id, started_at, duration_secs, category, note, manual, ended_by, playthrough_id, ended_at
               FROM sessions WHERE ended_at IS NOT NULL ORDER BY id",
        )?;
        let mut taken: BTreeSet<String> = names.sessions.values().map(|Named(name, _)| name.clone()).collect();
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let (id, game_id, start): (i64, String, i64) = (row.get(0)?, row.get(1)?, row.get(2)?);
            let Some(game) = names.games.get(&game_id) else { continue };
            let name = names.sessions.entry(id).or_insert_with(|| Named(free(format!("{game}@{start}"), |name| taken.contains(name)), game.clone())).0.clone();
            taken.insert(name.clone());
            let run = row.get::<_, Option<String>>(8)?.and_then(|id| names.runs.get(&id)).map(|Named(name, _)| name);
            let session = json!({
                "game": game, "start": start, "secs": row.get::<_, i64>(3)?, "category": row.get::<_, String>(4)?,
                "note": row.get::<_, String>(5)?, "manual": row.get::<_, i64>(6)? != 0, "endedBy": row.get::<_, Option<String>>(7)?, "run": run,
            });
            self.since.insert(format!("s/{name}"), row.get::<_, i64>(9)? * 1000);
            self.put(format!("s/{name}"), session);
        }
        Ok(())
    }

    fn read_logs(&mut self, conn: &Connection, names: &mut Names) -> rusqlite::Result<()> {
        let mut stmt = conn.prepare("SELECT id, game_id, at, secs, note, details, created_at, position, playthrough_id FROM game_logs ORDER BY id")?;
        let mut taken: BTreeSet<String> = names.logs.values().map(|Named(name, _)| name.clone()).collect();
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let (id, game_id, created): (i64, String, i64) = (row.get(0)?, row.get(1)?, row.get(6)?);
            let Some(game) = names.games.get(&game_id) else { continue };
            let name = names.logs.entry(id).or_insert_with(|| Named(free(format!("{game}@{created}"), |name| taken.contains(name)), game.clone())).0.clone();
            taken.insert(name.clone());
            let run = row.get::<_, Option<String>>(8)?.and_then(|id| names.runs.get(&id)).map(|Named(name, _)| name);
            let entry = json!({
                "game": game, "at": row.get::<_, i64>(2)?, "secs": row.get::<_, i64>(3)?, "note": row.get::<_, String>(4)?,
                "details": row.get::<_, String>(5)?, "created": created, "position": row.get::<_, i64>(7)?, "run": run,
            });
            self.since.insert(format!("l/{name}"), created * 1000);
            self.put(format!("l/{name}"), entry);
        }
        Ok(())
    }

    pub fn entries(&self, travels: Travels) -> BTreeMap<String, Value> {
        self.values.iter().filter(|(path, _)| travels.takes(path)).map(|(path, value)| (path.clone(), value.clone())).collect()
    }

    /// Another PC's list, with its names for games turned into ours.
    pub fn in_our_words(&self, theirs: &Entries, names: &mut Names) -> Entries {
        let abouts: BTreeMap<&str, &Value> = theirs
            .iter()
            .filter_map(|(path, Entry(_, about))| Some((path.strip_prefix("g/")?.strip_suffix("/about")?, about)))
            .collect();
        let ours = |name: &str, names: &Names| self.games.contains_key(name) || names.taken_off.contains(name);
        // A game is only one of theirs, so the ones that match by name go first.
        let mut claimed: BTreeSet<String> = abouts.keys().filter(|name| ours(name, names)).map(|name| name.to_string()).collect();
        let mut called: HashMap<&str, String> = HashMap::new();
        for (name, about) in abouts {
            if ours(name, names) {
                continue;
            }
            let known = names.aliases.get(name).filter(|name| ours(name, names)).cloned();
            let Some(own) = known.or_else(|| self.same_game(about, &claimed)) else { continue };
            claimed.insert(own.clone());
            names.aliases.insert(name.to_string(), own.clone());
            called.insert(name, own);
        }
        if called.is_empty() {
            return theirs.clone();
        }
        // `<game>@<moment>` starts with the game as well.
        let renamed = |name: &str| match name.split_once('@') {
            Some((game, moment)) => called.get(game).map(|own| format!("{own}@{moment}")),
            None => called.get(name).cloned(),
        }
        .unwrap_or_else(|| name.to_string());
        theirs
            .iter()
            .map(|(path, Entry(at, value))| {
                let mut value = value.clone();
                for key in ["game", "run"] {
                    if let Some(name) = value.get(key).and_then(Value::as_str).map(&renamed) {
                        value[key] = json!(name);
                    }
                }
                let path = match path.split_once('/') {
                    Some(("g", rest)) => match rest.rsplit_once('/') {
                        Some((name, field)) => {
                            if field == "run" {
                                value = value.as_str().map_or(Value::Null, |run| json!(renamed(run)));
                            }
                            format!("g/{}/{field}", renamed(name))
                        }
                        None => path.clone(),
                    },
                    Some((kind @ ("s" | "l" | "p"), name)) => format!("{kind}/{}", renamed(name)),
                    _ => path.clone(),
                };
                (path, Entry(*at, value))
            })
            .collect()
    }

    /// The game here that is the one another PC describes.
    fn same_game(&self, about: &Value, claimed: &BTreeSet<String>) -> Option<String> {
        let steam = about.get("steam").and_then(Value::as_i64);
        let rom = about.get("launch").and_then(rom_system);
        let title = plain(about.get("title")?.as_str()?);
        let mut games: Vec<(&String, &Game)> = self.games.iter().filter(|(name, game)| game.rom == rom && !claimed.contains(*name)).collect();
        games.sort_by_key(|(name, _)| *name);
        games
            .iter()
            .find(|(_, game)| steam.is_some() && game.steam == steam)
            .or_else(|| games.iter().find(|(_, game)| plain(&game.title) == title && (steam.is_none() || game.steam.is_none())))
            .map(|(name, _)| name.to_string())
    }

    /// Make the database match, in one go or not at all.
    pub fn apply(&mut self, db: &Db, entries: &Entries, travels: Travels, names: &mut Names) -> Result<(Brought, Extras), String> {
        let mut brought = Brought::default();
        if travels.games {
            for (path, Entry(_, about)) in entries {
                let Some(name) = path.strip_prefix("g/").and_then(|rest| rest.strip_suffix("/about")) else { continue };
                if about.is_null() || self.games.contains_key(name) || names.taken_off.contains(name) {
                    continue;
                }
                self.bring_game(db, name, about, names)?;
                brought.games += 1;
            }
        }
        let conn = db.lock()?;
        let whole = conn.unchecked_transaction().map_err(sql)?;
        let mut extras = Extras::default();
        let changed = |path: &str, value: &Value| self.values.get(path).unwrap_or(&Value::Null) != value;
        let mut runs: HashMap<String, String> = names.runs.iter().map(|(id, Named(name, _))| (name.clone(), id.clone())).collect();

        // Runs come first, because sessions and entries point at them.
        for (path, Entry(_, value)) in entries.iter().filter(|(path, value)| path.starts_with("p/") && changed(path, &value.1)) {
            let name = &path[2..];
            if value.is_null() {
                if let Some(id) = runs.get(name).cloned() {
                    if remove_run(&whole, &id).map_err(sql)? {
                        runs.remove(name);
                        brought.journal += 1;
                    }
                }
            } else if let Some(game) = self.game_of(value) {
                let id = runs.entry(name.to_string()).or_insert_with(|| name.replace('@', "-")).clone();
                write_run(&whole, &id, game, value).map_err(sql)?;
                names.runs.insert(id, Named(name.to_string(), text(value, "game").into()));
                brought.journal += 1;
            }
        }
        let run_of = |value: &Value| value.get("run").and_then(Value::as_str).and_then(|name| runs.get(name));

        let sessions: HashMap<String, i64> = names.sessions.iter().map(|(id, Named(name, _))| (name.clone(), *id)).collect();
        for (path, Entry(_, value)) in entries.iter().filter(|(path, value)| path.starts_with("s/") && changed(path, &value.1)) {
            let name = &path[2..];
            let here = sessions.get(name).copied();
            if value.is_null() {
                if let Some(id) = here {
                    whole.execute("DELETE FROM sessions WHERE id = ?1", params![id]).map_err(sql)?;
                    brought.sessions += 1;
                }
            } else if let Some(game) = self.game_of(value) {
                let id = write_session(&whole, here, game, value, run_of(value)).map_err(sql)?;
                names.sessions.insert(id, Named(name.to_string(), text(value, "game").into()));
                brought.sessions += 1;
            }
        }

        let logs: HashMap<String, i64> = names.logs.iter().map(|(id, Named(name, _))| (name.clone(), *id)).collect();
        for (path, Entry(_, value)) in entries.iter().filter(|(path, value)| path.starts_with("l/") && changed(path, &value.1)) {
            let name = &path[2..];
            let here = logs.get(name).copied();
            if value.is_null() {
                if let Some(id) = here {
                    whole.execute("DELETE FROM game_logs WHERE id = ?1", params![id]).map_err(sql)?;
                    brought.journal += 1;
                }
            } else if let Some(game) = self.game_of(value) {
                let id = write_log(&whole, here, game, value, run_of(value)).map_err(sql)?;
                names.logs.insert(id, Named(name.to_string(), text(value, "game").into()));
                brought.journal += 1;
            }
        }

        for (path, Entry(_, value)) in entries.iter().filter(|(path, value)| changed(path, &value.1)) {
            if let Some(name) = path.strip_prefix("o/") {
                extras.settings.insert(name.into(), value.clone());
                continue;
            }
            if let Some(name) = path.strip_prefix("v/") {
                extras.views.insert(name.into(), value.clone());
                continue;
            }
            let Some((name, field)) = path.strip_prefix("g/").and_then(|rest| rest.rsplit_once('/')) else { continue };
            let Some(id) = self.ids.get(name) else { continue };
            if FIELDS.contains(&field) {
                write_field(&whole, id, field, value).map_err(sql)?;
                brought.changes += 1;
            } else if field == "run" {
                if let Some(run) = value.as_str().and_then(|name| runs.get(name)) {
                    make_current(&whole, id, run).map_err(sql)?;
                }
            } else if field != "about" {
                let state = value.as_str().unwrap_or_default().to_string();
                extras.lists.entry(id.clone()).or_default().insert(field.into(), state);
                brought.changes += 1;
            }
        }
        // The notes box reads the game's own copy of the current run's notes.
        whole
            .execute(
                "UPDATE games SET notes = COALESCE((SELECT notes FROM playthroughs p WHERE p.game_id = games.id AND p.current = 1 LIMIT 1), notes)",
                [],
            )
            .map_err(sql)?;
        whole.commit().map_err(sql)?;
        Ok((brought, extras))
    }

    fn game_of(&self, value: &Value) -> Option<&str> {
        self.ids.get(value.get("game")?.as_str()?).map(String::as_str)
    }

    /// Put a game on the shelf that only another PC had.
    fn bring_game(&mut self, db: &Db, name: &str, about: &Value, names: &mut Names) -> Result<(), String> {
        let title = about.get("title").and_then(Value::as_str).unwrap_or_default().to_string();
        if title.trim().is_empty() {
            return Ok(());
        }
        let launch = about.get("launch").cloned().filter(|launch| match launch.get("kind").and_then(Value::as_str) {
            Some("steam") => true,
            Some("rom") => launch.get("path").and_then(Value::as_str).is_some_and(|path| std::path::Path::new(path).exists()),
            _ => false,
        });
        let planned = about.get("planned").and_then(Value::as_bool).unwrap_or(false);
        let field = |key: &str| about.get(key).filter(|value| !value.is_null()).map(Value::to_string);
        let number = |key: &str| about.get(key).and_then(Value::as_i64).unwrap_or(0);
        let now = crate::db::now();
        let conn = db.lock()?;
        let id = free(format!("synced-{:016x}", super::merge::fingerprint(&[name.as_bytes()])), |id| {
            conn.query_row("SELECT 1 FROM games WHERE id = ?1", params![id], |_| Ok(())).optional().ok().flatten().is_some()
        });
        conn.execute(
            "INSERT INTO games (id, title, launch, meta, hltb, hue, planned, in_library, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, title, launch.unwrap_or_else(|| json!({ "kind": "none" })).to_string(), field("meta"), field("hltb"), number("hue"), planned, !planned, number("added").clamp(1, now), now],
        )
        .map_err(sql)?;
        names.games.insert(id.clone(), name.into());
        self.ids.insert(name.into(), id.clone());
        self.games.insert(name.into(), Game { title, steam: None, rom: None, updated_at: 0 });
        Ok(())
    }
}

impl Here for Shelf {
    fn since(&self, path: &str) -> i64 {
        if let Some(at) = self.since.get(path) {
            return *at;
        }
        match path.split_once('/') {
            Some(("g", rest)) => rest.rsplit_once('/').and_then(|(name, _)| self.games.get(name)).map_or(0, |game| game.updated_at),
            // Settings have no date. A PC that joins follows the ones already there.
            _ if self.first => i64::MAX,
            _ => 0,
        }
    }

    fn removed(&self, path: &str, before: &Value) -> bool {
        match path.split_once('/') {
            Some(("g", rest)) => rest.rsplit_once('/').is_some_and(|(name, _)| self.games.contains_key(name)),
            // Taking a game off this PC takes its sessions along. That is not the
            // player saying they never played it.
            Some(("s" | "l" | "p", _)) => self.known.contains(path) && before.get("game").and_then(Value::as_str).is_some_and(|game| self.games.contains_key(game)),
            Some(("o" | "v", _)) => true,
            _ => false,
        }
    }
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn whole_number(value: &Value, key: &str) -> i64 {
    value.get(key).and_then(Value::as_i64).unwrap_or(0)
}

fn write_session(conn: &Connection, here: Option<i64>, game: &str, value: &Value, run: Option<&String>) -> rusqlite::Result<i64> {
    let (start, secs) = (whole_number(value, "start"), whole_number(value, "secs").max(0));
    let category = match text(value, "category") {
        "" => "Main story",
        category => category,
    };
    let manual = value.get("manual").and_then(Value::as_bool).unwrap_or(false);
    let ended_by = value.get("endedBy").and_then(Value::as_str);
    conn.execute(
        "INSERT INTO sessions (id, game_id, started_at, ended_at, last_seen, duration_secs, category, note, manual, ended_by, playthrough_id)
         VALUES (?1, ?2, ?3, ?3 + ?4, ?3 + ?4, ?4, ?5, ?6, ?7, ?8, COALESCE(?9, (SELECT id FROM playthroughs WHERE game_id = ?2 AND current = 1 LIMIT 1)))
         ON CONFLICT(id) DO UPDATE SET started_at = ?3, ended_at = ?3 + ?4, duration_secs = ?4, category = ?5, note = ?6, playthrough_id = COALESCE(?9, playthrough_id)",
        params![here, game, start, secs, category, text(value, "note"), manual, ended_by, run],
    )?;
    Ok(here.unwrap_or_else(|| conn.last_insert_rowid()))
}

fn write_log(conn: &Connection, here: Option<i64>, game: &str, value: &Value, run: Option<&String>) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO game_logs (id, game_id, at, secs, note, details, created_at, position, playthrough_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, COALESCE(?9, (SELECT id FROM playthroughs WHERE game_id = ?2 AND current = 1 LIMIT 1)))
         ON CONFLICT(id) DO UPDATE SET at = ?3, secs = ?4, note = ?5, details = ?6, position = ?8, playthrough_id = COALESCE(?9, playthrough_id)",
        params![
            here,
            game,
            whole_number(value, "at"),
            whole_number(value, "secs").max(0),
            text(value, "note"),
            text(value, "details"),
            whole_number(value, "created"),
            whole_number(value, "position"),
            run
        ],
    )?;
    Ok(here.unwrap_or_else(|| conn.last_insert_rowid()))
}

fn write_run(conn: &Connection, id: &str, game: &str, value: &Value) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO playthroughs (id, game_id, name, notes, position, created_at, current)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, NOT EXISTS (SELECT 1 FROM playthroughs WHERE game_id = ?2))
         ON CONFLICT(id) DO UPDATE SET name = ?3, notes = ?4, position = ?5",
        params![id, game, text(value, "name"), text(value, "notes"), whole_number(value, "position"), crate::db::now()],
    )?;
    Ok(())
}

/// Remove a run, unless it is the game's last. Its time moves to another run.
fn remove_run(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    let keep: Option<(String, String)> = conn
        .query_row(
            "SELECT k.id, k.game_id FROM playthroughs k JOIN playthroughs gone ON gone.game_id = k.game_id
              WHERE gone.id = ?1 AND k.id != ?1 ORDER BY k.current DESC, k.position LIMIT 1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((keep, game)) = keep else { return Ok(false) };
    conn.execute("UPDATE sessions SET playthrough_id = ?1 WHERE playthrough_id = ?2", params![keep, id])?;
    conn.execute("DELETE FROM playthroughs WHERE id = ?1", params![id])?;
    conn.execute(
        "UPDATE playthroughs SET current = 1 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM playthroughs WHERE game_id = ?2 AND current = 1)",
        params![keep, game],
    )?;
    Ok(true)
}

fn make_current(conn: &Connection, game: &str, run: &str) -> rusqlite::Result<()> {
    conn.execute("UPDATE playthroughs SET current = (id = ?1) WHERE game_id = ?2", params![run, game])?;
    Ok(())
}

fn write_field(conn: &Connection, id: &str, field: &str, value: &Value) -> rusqlite::Result<()> {
    let number = value.as_i64().unwrap_or(0);
    let set = |column: &str, value: &dyn rusqlite::ToSql| {
        conn.execute(&format!("UPDATE games SET {column} = ?1 WHERE id = ?2"), params![value, id]).map(|_| ())
    };
    match field {
        "status" => match value.as_str() {
            Some(status @ ("playing" | "completed" | "dropped")) => set("status", &status),
            _ => set("status", &"backlog"),
        },
        "favorite" => set("favorite", &value.as_bool().unwrap_or(false)),
        "hidden" => set("hidden", &value.as_bool().unwrap_or(false)),
        "rating" => set("my_rating", &number.clamp(0, 10)),
        "review" => set("review", &value.as_str().unwrap_or_default()),
        "manual" => set("manual_play_secs", &number.max(0)),
        "achievements" => set("achievements", &if value.is_array() { value.to_string() } else { "[]".into() }),
        _ => Ok(()),
    }
}
