//! The library, in SQLite.
//!
//! One row per game and one row per play session. Playtime is then always a sum
//! of real sessions rather than a number in a file that can drift away from
//! reality, and the history survives the app being closed, moved or upgraded.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Bumped whenever the schema below changes, and never guessed at.
///
/// 2, the metadata column is called `meta` rather than `igdb`, since Orbit no
///     longer talks to IGDB at all, and a game can list the programs it wants
///     started alongside it.
/// 5, a game can be on the library's shelf before it has a program to start.
/// 6, a game can be hidden from the library without being removed from it.
/// 7, a log entry can keep extra details apart from its short summary.
/// 8, a game can have more than one playthrough, each with its own journal
///    and its own notes. Time already counted stays on the game.
/// 10, a game can carry the player's own rating and review.
const SCHEMA_VERSION: i64 = 10;

/// How a session came to an end. Short enough to read in a table.
pub const ENDED_MANUAL: &str = "manual";
pub const ENDED_PROCESS: &str = "process exit";
pub const ENDED_FAILED: &str = "failed";
pub const ENDED_RECOVERED: &str = "recovered";
/// The app was closed while a session was running, so the clock stopped with
/// it. The time up to that moment is the player's and is kept.
pub const ENDED_APP_CLOSED: &str = "app closed";

/// Seconds since the Unix epoch, which is what every timestamp in here is.
pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// The same moment in milliseconds, for a UI clock that must not drift.
pub fn epoch_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// The library. One connection, guarded, behind Tauri's shared state.
pub struct Db {
    conn: Mutex<Connection>,
}

/// A game as the front end wants it, with playtime worked out from its sessions.
///
/// The names match the front end's own `Game` interface on purpose, so the UI
/// does not have to know any of this happened.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameRow {
    pub id: String,
    pub title: String,
    pub exe_path: Option<String>,
    pub install_dir: Option<String>,
    /// `C:`, worked out from the install folder.
    pub drive: String,
    pub size_bytes: u64,
    pub size_gb: f64,
    pub status: String,
    pub favorite: bool,
    /// A total the player typed in, which wins over the sum of sessions.
    pub manual_play_secs: i64,
    pub cover_path: Option<String>,
    pub launch: Value,
    /// What a store knows about the game. The field was called `igdb` before
    /// IGDB was dropped; the name now says what it holds rather than where it
    /// came from.
    pub meta: Option<Value>,
    pub hltb: Option<Value>,
    /// Programs Orbit starts at the same time as the game.
    pub companions: Vec<Companion>,
    /// Something the player means to play, which is not on this machine yet.
    pub planned: bool,
    /// On the library's shelf with nothing to start yet: added by title alone,
    /// waiting for its program or kept as a game timed by hand.
    pub in_library: bool,
    /// Kept out of the library without being removed from it.
    pub hidden: bool,
    /// The player's own rating in half stars, 1 to 10, or 0 for none.
    pub my_rating: i64,
    /// What the player thought of it, in their own words.
    pub review: String,
    /// Achievements, as last read, with the ones the player has ticked.
    pub achievements: Vec<serde_json::Value>,
    pub notes: String,
    pub hue: i64,
    #[serde(rename = "addedAt")]
    pub created_at: String,
    pub last_played: Option<String>,
    /// Everything played, in seconds: the sessions plus the time typed in.
    ///
    /// Seconds rather than minutes, because rounding down hid short sessions
    /// entirely: ninety seconds of play reported as one whole minute, and a run
    /// of sessions under a minute added up to nothing at all.
    pub play_secs: i64,
    pub session_count: i64,
    pub longest_secs: i64,
    /// True while a session for this game is open right now.
    pub running: bool,
}

/// A program started alongside a game, such as a frame-rate tool or a mod
/// manager. `args` is kept as typed, exactly like a launch target's.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Companion {
    pub path: String,
    #[serde(default)]
    pub args: String,
    /// A web page opened in the system browser when the game starts.
    #[serde(default)]
    pub url: Option<String>,
    /// If run from the Play dropdown, count it as a session for this game.
    #[serde(default)]
    pub counts_as_playing: bool,
    /// What the player called this profile. Empty for a plain program.
    #[serde(default)]
    pub name: Option<String>,
    /// `alongside` rides with every launch; `alternative` is picked from Play.
    #[serde(default)]
    pub when: Option<String>,
    /// Programs (or a `http` page) started when this profile is chosen.
    #[serde(default)]
    pub starts: Vec<String>,
    /// Arguments added to the game's own for this profile.
    #[serde(default)]
    pub extra_args: Option<String>,
    /// A different working directory, such as a different mod set.
    #[serde(default)]
    pub working_dir: Option<String>,
}

impl Companion {
    /// Whether this entry rides along with every launch.
    ///
    /// Everything saved before profiles existed is a program started with the
    /// game, and `when` did not exist to say so - so a missing value means
    /// alongside, not a thing to be offered and ignored.
    pub fn is_alongside(&self) -> bool {
        !matches!(self.when.as_deref(), Some("alternative"))
    }
}

/// One play session.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: i64,
    pub game_id: String,
    pub game_title: String,
    pub started_at: i64,
    /// `None` while the session is still going.
    pub ended_at: Option<i64>,
    pub duration_secs: i64,
    pub category: String,
    pub note: String,
    /// True when the player typed the time in rather than playing.
    pub manual: bool,
    pub ended_by: Option<String>,
    /// Which run this time belongs to. The total on the game is unchanged.
    #[serde(default)]
    pub playthrough_id: Option<String>,
    #[serde(default)]
    pub playthrough_name: String,
}

/// A player's own note about a game.
///
/// Nothing writes these automatically: the player says what happened, when, and
/// how long it took, which is a different thing from a tracked session.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogRow {
    pub id: i64,
    pub game_id: String,
    /// Filled in wherever the game is joined; empty on a bare row.
    #[serde(default)]
    pub game_title: String,
    /// When it happened, as Unix seconds, to the minute the player chose.
    pub at: i64,
    /// How much time the note is about, in seconds.
    pub secs: i64,
    pub note: String,
    /// A longer free-text note about this entry, apart from what happened.
    pub details: String,
    pub created_at: i64,
    /// Which run this entry belongs to. Empty only on a row the migration missed.
    #[serde(default)]
    pub playthrough_id: Option<String>,
    #[serde(default)]
    pub playthrough_name: String,
}

/// One run of a game: its journal entries and the notes that belong with them.
///
/// Time already counted stays on the game. A playthrough is a separate record,
/// not a second copy of the playtime.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaythroughRow {
    pub id: String,
    pub game_id: String,
    pub name: String,
    pub notes: String,
    pub current: bool,
}

/// The run a game is writing into, and how many runs it has.
///
/// A list can then count that run without asking once per game. The count is
/// what lets an entry with no run yet be treated the way the journal treats it:
/// it is shown on Main, or on the only run.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentPlaythrough {
    pub game_id: String,
    pub id: String,
    pub name: String,
    pub runs: i64,
}

/// Library-wide figures for the statistics row.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// Sum of every game's *effective* playtime, so a manual total counts.
    pub total_secs: i64,
    /// The sessions on their own, without any time typed in by hand.
    pub session_secs: i64,
    /// Games with at least one session, counted from the sessions themselves.
    ///
    /// Reading this off the library's playtime instead meant deleting every
    /// session of a game left it counted as tracked, because a manual total, or
    /// a row that had not been recomputed, still added up to something.
    pub tracked_games: i64,
    pub total_games: i64,
    pub session_count: i64,
    pub longest_secs: i64,
    pub first_play: Option<i64>,
    pub last_play: Option<i64>,
}

impl Db {
    /// Open (creating if needed) the database in Orbit's data folder.
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        let conn =
            Connection::open(path).map_err(|e| format!("Could not open the library: {e}"))?;
        Self::prepare(conn)
    }

    /// An in-memory database, for tests.
    #[cfg(test)]
    pub fn open_memory() -> Result<Self, String> {
        Self::prepare(Connection::open_in_memory().map_err(|e| e.to_string())?)
    }

    fn prepare(conn: Connection) -> Result<Self, String> {
        // WAL keeps a read from blocking a write, and NORMAL is the right trade
        // for a single-user desktop app.
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| format!("Could not set the journal mode: {e}"))?;
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| format!("Could not enable foreign keys: {e}"))?;
        conn.pragma_update(None, "synchronous", "NORMAL")
            .map_err(|e| format!("Could not set the sync mode: {e}"))?;
        Self::migrate(&conn)?;
        Self::close_orphans(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Close whatever a closed app left open, so nothing pretends to be running.
    ///
    /// Done on every open rather than only when migrating: an app that is killed
    /// mid-session comes back to a schema that is already current, and that
    /// session still needs closing.
    ///
    /// Every open session is closed here, at its heartbeat. Orbit starting up is
    /// proof that nothing it was watching is still being watched, and a session
    /// left open is a game the interface would show as running with a clock
    /// ticking on it. The time up to the last heartbeat is the player's and is
    /// kept; the time between the app dying and this moment is not counted,
    /// because nobody knows whether the game was still open for any of it.
    ///
    /// A session from before this column existed has no heartbeat, so it ends
    /// where it started. That loses the time of one session in a library that
    /// predates the fix, which is better than counting a night of playtime for a
    /// game that may have been closed after five minutes.
    fn close_orphans(conn: &Connection) -> Result<(), String> {
        let closed = conn
            .execute(
                "UPDATE sessions
                    SET ended_at      = COALESCE(last_seen, started_at),
                        duration_secs = MAX(0, COALESCE(last_seen, started_at) - started_at),
                        ended_by      = ?1
                  WHERE ended_at IS NULL",
                params![ENDED_RECOVERED],
            )
            .map_err(|e| format!("Could not tidy up open sessions: {e}"))?;
        if closed > 0 {
            log::info!("closed {closed} session(s) left open by a previous run");
        }
        Ok(())
    }

    /// Create anything that is missing, one step at a time.
    ///
    /// Gated on `user_version`, so opening an existing library does nothing and
    /// opening it twice in a row is harmless.
    fn migrate(conn: &Connection) -> Result<(), String> {
        let version: i64 = conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(|e| format!("Could not read the schema version: {e}"))?;
        if version >= SCHEMA_VERSION {
            return Ok(());
        }
        log::info!("migrating the library from schema {version} to {SCHEMA_VERSION}");

        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS games (
                id               TEXT    PRIMARY KEY,
                title            TEXT    NOT NULL,
                launch           TEXT    NOT NULL DEFAULT '{"kind":"none"}',
                exe_path         TEXT,
                install_dir      TEXT,
                size_bytes       INTEGER NOT NULL DEFAULT 0,
                status           TEXT    NOT NULL DEFAULT 'backlog',
                favorite         INTEGER NOT NULL DEFAULT 0,
                manual_play_secs INTEGER NOT NULL DEFAULT 0,
                cover_path       TEXT,
                meta             TEXT,
                hltb             TEXT,
                companions       TEXT    NOT NULL DEFAULT '[]',
                planned          INTEGER NOT NULL DEFAULT 0,
                in_library       INTEGER NOT NULL DEFAULT 0,
                hidden           INTEGER NOT NULL DEFAULT 0,
                my_rating        INTEGER NOT NULL DEFAULT 0,
                review           TEXT    NOT NULL DEFAULT '',
                achievements     TEXT    NOT NULL DEFAULT '[]',
                notes            TEXT    NOT NULL DEFAULT '',
                logs             TEXT    NOT NULL DEFAULT '[]',
                hue              INTEGER NOT NULL DEFAULT 0,
                created_at       INTEGER NOT NULL,
                updated_at       INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                game_id       TEXT    NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                started_at    INTEGER NOT NULL,
                ended_at      INTEGER,
                -- The last time the app was sure the game was still going. A
                -- session that is still open when Orbit starts was left behind
                -- by something, and this is where its time is cut off.
                last_seen     INTEGER,
                duration_secs INTEGER NOT NULL DEFAULT 0,
                category      TEXT    NOT NULL DEFAULT 'Main story',
                note          TEXT    NOT NULL DEFAULT '',
                manual        INTEGER NOT NULL DEFAULT 0,
                ended_by      TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_game    ON sessions(game_id);
            CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at DESC);

            -- The player's own notes: what happened, when, and how long it took.
            -- Written by hand, never by the tracker.
            CREATE TABLE IF NOT EXISTS game_logs (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                game_id    TEXT    NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                at         INTEGER NOT NULL,
                secs       INTEGER NOT NULL DEFAULT 0,
                note       TEXT    NOT NULL DEFAULT '',
                details    TEXT    NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                -- Where the player put it in their own order. Everything starts
                -- at zero, which falls back to newest first.
                position   INTEGER NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS idx_game_logs_game ON game_logs(game_id, at DESC);
            "#,
        )
        .map_err(|e| format!("Could not build the library: {e}"))?;

        // Anything a version 1 library has that version 2 spells differently.
        Self::upgrade_to_2(conn)?;
        // Version 3 adds what a game planned rather than installed needs, plus
        // the player's own order for each game's log.
        Self::upgrade_to_3(conn)?;
        // Version 4 adds the heartbeat, so a session left open by a crash has
        // an end that is known rather than guessed.
        Self::upgrade_to_4(conn)?;

        // Version 5 adds the shelf flag: a game put in the library by hand,
        // which has nothing to start yet but is not a plan either.
        Self::upgrade_to_5(conn)?;

        // Version 6 adds hiding: a game that is still in the library, with its
        // sessions and its notes, and simply out of the way.
        Self::upgrade_to_6(conn)?;

        // Version 7 separates the short event label from the player's longer
        // free-text note about that log entry.
        Self::upgrade_to_7(conn)?;

        // Version 8 gives a game more than one run. Each playthrough keeps its
        // own journal and its own notes. Time already counted stays on the game.
        Self::upgrade_to_8(conn)?;

        // Version 9 stops a library accumulating one "Started playing" note per
        // launch. The Journal is the player's own writing; Orbit only ever adds
        // that one line, once, the first time a game is played.
        Self::upgrade_to_9(conn)?;

        // Version 10 gives a game the player's own rating and review.
        Self::upgrade_to_10(conn)?;

        conn.pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|e| format!("Could not record the schema version: {e}"))?;
        Ok(())
    }

    /// Bring a version 1 library up to date, or do nothing to a new one.
    ///
    /// Both steps are conditional because a fresh library is built by the batch
    /// above and already has the right shape.
    fn upgrade_to_2(conn: &Connection) -> Result<(), String> {
        let names: Vec<String> = {
            let mut stmt = conn
                .prepare("PRAGMA table_info(games)")
                .map_err(|e| format!("Could not read the library layout: {e}"))?;
            // Collected into a binding here rather than returned as the block's
            // own expression: the rows borrow the statement, and a tail
            // expression outlives the locals it borrows from.
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(1))
                .map_err(|e| format!("Could not read the library layout: {e}"))?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Could not read the library layout: {e}"))?;
            rows
        };

        if names.iter().any(|c| c == "igdb") && !names.iter().any(|c| c == "meta") {
            // IGDB is gone from the app, but the details it fetched are still
            // the player's data, kept under a name that says what they are
            // rather than where they came from.
            conn.execute("ALTER TABLE games RENAME COLUMN igdb TO meta", [])
                .map_err(|e| format!("Could not rename the metadata column: {e}"))?;
            log::info!("renamed games.igdb to games.meta");
        }
        if !names.iter().any(|c| c == "companions") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN companions TEXT NOT NULL DEFAULT '[]'",
                [],
            )
            .map_err(|e| format!("Could not add the companions column: {e}"))?;
            log::info!("added games.companions");
        }
        Ok(())
    }

    /// Bring a version 1 or 2 library up to date.
    ///
    /// Every step is conditional, because a fresh library is built by the batch
    /// above and already has these.
    fn upgrade_to_3(conn: &Connection) -> Result<(), String> {
        let columns = |table: &str, conn: &Connection| -> Result<Vec<String>, String> {
            let mut stmt = conn
                .prepare(&format!("PRAGMA table_info({table})"))
                .map_err(|e| format!("Could not read the library layout: {e}"))?;
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(1))
                .map_err(|e| format!("Could not read the library layout: {e}"))?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Could not read the library layout: {e}"))?;
            Ok(rows)
        };

        let games = columns("games", conn)?;
        if !games.iter().any(|c| c == "planned") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN planned INTEGER NOT NULL DEFAULT 0",
                [],
            )
            .map_err(|e| format!("Could not add the planned column: {e}"))?;
            log::info!("added games.planned");
        }
        if !games.iter().any(|c| c == "achievements") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN achievements TEXT NOT NULL DEFAULT '[]'",
                [],
            )
            .map_err(|e| format!("Could not add the achievements column: {e}"))?;
            log::info!("added games.achievements");
        }

        let logs = columns("game_logs", conn)?;
        if !logs.iter().any(|c| c == "position") {
            conn.execute(
                "ALTER TABLE game_logs ADD COLUMN position INTEGER NOT NULL DEFAULT 0",
                [],
            )
            .map_err(|e| format!("Could not add the log order column: {e}"))?;
            log::info!("added game_logs.position");
        }
        Ok(())
    }

    /// Bring a version 3 library up to date.
    ///
    /// One column: the last moment a session was seen to be alive. Sessions that
    /// were already open when this arrived have no heartbeat to show, so they
    /// are treated as having ended where they started: Orbit does not know how
    /// long they were played, and inventing a number would put time in the
    /// library that nobody spent.
    fn upgrade_to_4(conn: &Connection) -> Result<(), String> {
        let mut stmt = conn
            .prepare("PRAGMA table_info(sessions)")
            .map_err(|e| format!("Could not read the session layout: {e}"))?;
        let columns = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Could not read the session layout: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the session layout: {e}"))?;
        drop(stmt);

        if !columns.iter().any(|c| c == "last_seen") {
            conn.execute("ALTER TABLE sessions ADD COLUMN last_seen INTEGER", [])
                .map_err(|e| format!("Could not add the session heartbeat: {e}"))?;
            log::info!("added sessions.last_seen");
        }
        Ok(())
    }

    /// Bring a version 4 library up to date.
    ///
    /// One column: whether a game belongs to the library before it has a
    /// program. Everything already in the library has one, so they read as
    /// `false` and behave exactly as they did.
    fn upgrade_to_5(conn: &Connection) -> Result<(), String> {
        let mut stmt = conn
            .prepare("PRAGMA table_info(games)")
            .map_err(|e| format!("Could not read the library layout: {e}"))?;
        let columns = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Could not read the library layout: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the library layout: {e}"))?;
        drop(stmt);

        if !columns.iter().any(|c| c == "in_library") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN in_library INTEGER NOT NULL DEFAULT 0",
                [],
            )
            .map_err(|e| format!("Could not add the library shelf column: {e}"))?;
            log::info!("added games.in_library");
        }
        Ok(())
    }

    /// Bring a version 5 library up to date.
    ///
    /// One column: whether a game is being kept out of sight. Nothing in the
    /// library is hidden by it, so every game already there behaves as before.
    fn upgrade_to_6(conn: &Connection) -> Result<(), String> {
        let mut stmt = conn
            .prepare("PRAGMA table_info(games)")
            .map_err(|e| format!("Could not read the library layout: {e}"))?;
        let columns = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Could not read the library layout: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the library layout: {e}"))?;
        drop(stmt);

        if !columns.iter().any(|c| c == "hidden") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0",
                [],
            )
            .map_err(|e| format!("Could not add the hidden column: {e}"))?;
            log::info!("added games.hidden");
        }
        Ok(())
    }

    /// Bring a version 6 library up to date.
    ///
    /// Extra detail belongs to the log row itself, not to the game's general
    /// notes, so it remains with that moment when the entry is edited or moved.
    fn upgrade_to_7(conn: &Connection) -> Result<(), String> {
        let mut stmt = conn
            .prepare("PRAGMA table_info(game_logs)")
            .map_err(|e| format!("Could not read the log layout: {e}"))?;
        let columns = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Could not read the log layout: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the log layout: {e}"))?;
        drop(stmt);

        if !columns.iter().any(|column| column == "details") {
            conn.execute(
                "ALTER TABLE game_logs ADD COLUMN details TEXT NOT NULL DEFAULT ''",
                [],
            )
            .map_err(|e| format!("Could not add details to game logs: {e}"))?;
            log::info!("added game_logs.details");
        }
        Ok(())
    }

    /// Keep only the first "Started playing" note a launch ever wrote.
    ///
    /// A note is the player's own writing, so the only line Orbit adds is the
    /// first one - and until now the front end added another on every launch,
    /// which filled a Journal with the same sentence. The extra copies are
    /// removed here, keeping the earliest one for each game (and the note's
    /// playthrough), because that is the one that records when the game was
    /// first opened. Nothing else in the log is touched.
    fn upgrade_to_9(conn: &Connection) -> Result<(), String> {
        let removed = conn
            .execute(
                "DELETE FROM game_logs
                  WHERE note = 'Started playing'
                    AND id NOT IN (
                        SELECT MIN(id) FROM game_logs
                         WHERE note = 'Started playing'
                         GROUP BY game_id, COALESCE(playthrough_id, '')
                    )",
                [],
            )
            .map_err(|e| format!("Could not tidy the first-play notes: {e}"))?;
        if removed > 0 {
            log::info!("removed {removed} repeated first-play notes");
        }
        Ok(())
    }

    /// Two columns for what the player thought of a game. Nothing is rated yet.
    fn upgrade_to_10(conn: &Connection) -> Result<(), String> {
        add_column(
            conn,
            "games",
            "my_rating",
            "ALTER TABLE games ADD COLUMN my_rating INTEGER NOT NULL DEFAULT 0",
        )?;
        add_column(
            conn,
            "games",
            "review",
            "ALTER TABLE games ADD COLUMN review TEXT NOT NULL DEFAULT ''",
        )
    }

    /// One playthrough per game that does not have one yet, and a column so a
    /// journal entry or a session can say which run it belongs to.
    ///
    /// Existing notes and entries move onto a playthrough called Main. Nothing
    /// about playtime is rewritten: a session keeps its duration, and only gains
    /// a name for the run it was played on.
    fn upgrade_to_8(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS playthroughs (
                id         TEXT    PRIMARY KEY,
                game_id    TEXT    NOT NULL,
                name       TEXT    NOT NULL,
                notes      TEXT    NOT NULL DEFAULT '',
                position   INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                current    INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_playthroughs_game ON playthroughs(game_id, position);",
        )
        .map_err(|e| format!("Could not add playthroughs: {e}"))?;

        add_column(
            conn,
            "game_logs",
            "playthrough_id",
            "ALTER TABLE game_logs ADD COLUMN playthrough_id TEXT",
        )?;
        add_column(
            conn,
            "sessions",
            "playthrough_id",
            "ALTER TABLE sessions ADD COLUMN playthrough_id TEXT",
        )?;
        conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_game_logs_playthrough ON game_logs(playthrough_id);
             CREATE INDEX IF NOT EXISTS idx_sessions_playthrough ON sessions(playthrough_id);",
        )
        .map_err(|e| format!("Could not index playthroughs: {e}"))?;

        let games: Vec<(String, String)> = {
            let mut stmt = conn
                .prepare("SELECT id, COALESCE(notes, '') FROM games")
                .map_err(|e| format!("Could not read games for playthroughs: {e}"))?;
            let rows = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|e| format!("Could not read games for playthroughs: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Could not read games for playthroughs: {e}"))?
        };
        for (game_id, notes) in games {
            let count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM playthroughs WHERE game_id = ?1",
                    params![game_id],
                    |r| r.get(0),
                )
                .map_err(|e| format!("Could not read playthroughs: {e}"))?;
            if count > 0 {
                continue;
            }
            let id = fresh_playthrough_id();
            conn.execute(
                "INSERT INTO playthroughs (id, game_id, name, notes, position, created_at, current)
                 VALUES (?1, ?2, 'Main', ?3, 0, ?4, 1)",
                params![id, game_id, notes, now()],
            )
            .map_err(|e| format!("Could not keep the existing notes: {e}"))?;
        }
        // Anything written before this version has no run yet. It belongs to
        // Main, which is the run that was already there.
        conn.execute_batch(
            "UPDATE game_logs
                SET playthrough_id = (
                    SELECT id FROM playthroughs
                     WHERE game_id = game_logs.game_id AND current = 1
                     LIMIT 1
                )
              WHERE playthrough_id IS NULL;
             UPDATE sessions
                SET playthrough_id = (
                    SELECT id FROM playthroughs
                     WHERE game_id = sessions.game_id AND current = 1
                     LIMIT 1
                )
              WHERE playthrough_id IS NULL;",
        )
        .map_err(|e| format!("Could not attach existing notes to a playthrough: {e}"))?;
        log::info!("playthroughs are in place");
        Ok(())
    }

    pub(crate) fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|_| "The library is not usable.".to_string())
    }

    // ------------------------------------------------------------- the library

    /// Every game, with playtime worked out.
    pub fn list_games(&self) -> Result<Vec<GameRow>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT g.id, g.title, g.launch, g.exe_path, g.install_dir, g.size_bytes,
                       g.status, g.favorite, g.manual_play_secs, g.cover_path,
                       g.meta, g.hltb, g.notes, g.companions, g.hue, g.created_at,
                       COALESCE(SUM(s.duration_secs), 0)              AS total_secs,
                       COUNT(s.id)                                    AS session_count,
                       COALESCE(MAX(s.duration_secs), 0)              AS longest_secs,
                       MIN(s.started_at)                              AS first_play,
                       MAX(COALESCE(s.ended_at, s.started_at))        AS last_end,
                       COALESCE(SUM(CASE WHEN s.ended_at IS NULL THEN 1 ELSE 0 END), 0) AS open_count,
                       g.planned, g.achievements, g.in_library, g.hidden,
                       g.my_rating, g.review
                  FROM games g
                  LEFT JOIN sessions s ON s.game_id = g.id
                 GROUP BY g.id
                 ORDER BY g.title COLLATE NOCASE
                "#,
            )
            .map_err(|e| format!("Could not read the library: {e}"))?;

        let rows = stmt
            .query_map([], |r| {
                let launch: Option<String> = r.get(2)?;
                let meta: Option<String> = r.get(10)?;
                let hltb: Option<String> = r.get(11)?;
                let companions: Option<String> = r.get(13)?;
                let created_at: i64 = r.get(15)?;
                let total_secs: i64 = r.get(16)?;
                let session_count: i64 = r.get(17)?;
                let longest_secs: i64 = r.get(18)?;
                let last_end: Option<i64> = r.get(20)?;
                let open_count: i64 = r.get(21)?;
                let manual_play_secs: i64 = r.get(8)?;
                let size_bytes: i64 = r.get(5)?;
                let install_dir: Option<String> = r.get(4)?;
                let achievements: Option<String> = r.get(23)?;
                let in_library: i64 = r.get(24)?;
                let hidden: i64 = r.get(25)?;

                // The typed-in time is time played away from Orbit, so it adds to
                // what the sessions recorded rather than standing in for it.
                // Replacing the sum is what made a game with ten hours of
                // sessions and a five hour correction report five hours.
                let effective = total_secs.saturating_add(manual_play_secs);

                Ok(GameRow {
                    // No folder means no drive. Guessing C: listed every game
                    // that had not been installed anywhere under the system
                    // drive, which is a lie about where the player's files are.
                    drive: install_dir
                        .as_deref()
                        .map(|p| crate::storage::drive_of(Path::new(p)))
                        .unwrap_or_default(),
                    id: r.get(0)?,
                    title: r.get(1)?,
                    launch: parse(launch.as_deref(), r#"{"kind":"none"}"#),
                    exe_path: r.get(3)?,
                    install_dir,
                    size_bytes: size_bytes.max(0) as u64,
                    size_gb: size_bytes.max(0) as f64 / 1e9,
                    status: r.get(6)?,
                    favorite: r.get::<_, i64>(7)? != 0,
                    manual_play_secs,
                    cover_path: r.get(9)?,
                    meta: meta.as_deref().and_then(|v| serde_json::from_str(v).ok()),
                    hltb: hltb.as_deref().and_then(|v| serde_json::from_str(v).ok()),
                    notes: r.get(12)?,
                    companions: parse_vec(companions.as_deref()),
                    planned: r.get::<_, i64>(22)? != 0,
                    in_library: in_library != 0,
                    hidden: hidden != 0,
                    my_rating: r.get(26)?,
                    review: r.get(27)?,
                    achievements: achievements
                        .as_deref()
                        .and_then(|v| serde_json::from_str::<Vec<Value>>(v).ok())
                        .unwrap_or_default(),
                    hue: r.get(14)?,
                    created_at: iso8601(created_at),
                    last_played: last_end.map(iso8601),
                    play_secs: effective,
                    session_count,
                    longest_secs,
                    running: open_count > 0,
                })
            })
            .map_err(|e| format!("Could not read the library: {e}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the library: {e}"))
    }

    pub fn game(&self, id: &str) -> Result<Option<GameRow>, String> {
        Ok(self.list_games()?.into_iter().find(|g| g.id == id))
    }

    /// Insert a game, or update the one with the same id.
    pub fn upsert_game(&self, game: &GameWrite) -> Result<(), String> {
        if game.id.trim().is_empty() {
            return Err("A game needs an id.".into());
        }
        if game.title.trim().is_empty() {
            return Err("A game needs a title.".into());
        }
        let size_bytes: i64 = match (game.size_bytes, game.size_gb) {
            (Some(b), _) if b > 0 => b as i64,
            (_, Some(gb)) if gb > 0.0 => (gb * 1e9).round() as i64,
            _ => 0,
        };
        let conn = self.lock()?;
        conn.execute(
            r#"
            INSERT INTO games (id, title, launch, exe_path, install_dir, size_bytes,
                               status, favorite, manual_play_secs, cover_path, meta,
                               hltb, notes, companions, hue, planned, achievements,
                               in_library, hidden, my_rating, review, created_at, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?17, ?18, ?19, ?20, ?21, ?22, ?16, ?16)
            ON CONFLICT(id) DO UPDATE SET
                title            = excluded.title,
                launch           = excluded.launch,
                exe_path         = excluded.exe_path,
                install_dir      = excluded.install_dir,
                size_bytes       = excluded.size_bytes,
                status           = excluded.status,
                favorite         = excluded.favorite,
                manual_play_secs = excluded.manual_play_secs,
                cover_path       = excluded.cover_path,
                meta             = excluded.meta,
                hltb             = excluded.hltb,
                notes            = excluded.notes,
                companions       = excluded.companions,
                hue              = excluded.hue,
                planned          = excluded.planned,
                achievements     = excluded.achievements,
                in_library       = excluded.in_library,
                hidden           = excluded.hidden,
                my_rating        = excluded.my_rating,
                review           = excluded.review,
                updated_at       = excluded.updated_at
            "#,
            params![
                game.id.trim(),
                game.title.trim(),
                json(
                    &game
                        .launch
                        .clone()
                        .unwrap_or_else(|| serde_json::json!({"kind": "none"}))
                ),
                game.exe_path,
                game.install_dir,
                size_bytes,
                game.status.trim(),
                i64::from(game.favorite),
                game.manual_play_secs.max(0),
                game.cover_path,
                game.meta.as_ref().map(|v| v.to_string()),
                game.hltb.as_ref().map(|v| v.to_string()),
                game.notes,
                serde_json::to_string(&game.companions).unwrap_or_else(|_| "[]".into()),
                game.hue,
                now(),
                i64::from(game.planned),
                serde_json::to_string(&game.achievements).unwrap_or_else(|_| "[]".into()),
                i64::from(game.in_library),
                i64::from(game.hidden),
                game.my_rating.clamp(0, 10),
                game.review,
            ],
        )
        .map_err(|e| format!("Could not save {}: {e}", game.title))?;
        // A new game needs a run for its notes. An existing game already has
        // one, and a save of its other fields must not rewrite that run.
        ensure_playthrough(&conn, game.id.trim(), &game.notes)?;
        Ok(())
    }

    pub fn delete_game(&self, id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        // Sessions go with it, through `ON DELETE CASCADE`. Playthroughs are
        // not a child of that constraint, so they go explicitly.
        conn.execute("DELETE FROM playthroughs WHERE game_id = ?1", params![id])
            .map_err(|e| format!("Could not remove that game: {e}"))?;
        conn.execute("DELETE FROM games WHERE id = ?1", params![id])
            .map_err(|e| format!("Could not remove that game: {e}"))?;
        Ok(())
    }

    /// Change only how a game is launched, leaving the rest of it alone.
    pub fn set_launch(&self, id: &str, launch: &Value) -> Result<(), String> {
        let conn = self.lock()?;
        let changed = conn
            .execute(
                "UPDATE games SET launch = ?1, updated_at = ?2 WHERE id = ?3",
                params![json(launch), now(), id],
            )
            .map_err(|e| format!("Could not save the launch settings: {e}"))?;
        if changed == 0 {
            return Err("That game is not in the library.".into());
        }
        Ok(())
    }

    /// Set the playtime a player wants to see, sessions and all.
    ///
    /// The player types the total they have in mind, so the difference from what
    /// the sessions recorded is stored as the correction. Setting a total equal to
    /// the session sum therefore clears any earlier correction rather than adding
    /// to it, and a total below the session sum is refused: the sessions are the
    /// real record and cannot be edited away from here.
    pub fn set_playtime(&self, id: &str, total_secs: i64) -> Result<(), String> {
        let conn = self.lock()?;
        let recorded: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(duration_secs), 0) FROM sessions WHERE game_id = ?1",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| format!("Could not read the playtime: {e}"))?;
        if total_secs < recorded {
            return Err(
                "The sessions already add up to more than that. Edit or remove a session to lower it."
                    .to_string(),
            );
        }
        let correction = total_secs - recorded;
        let changed = conn
            .execute(
                "UPDATE games SET manual_play_secs = ?1, updated_at = ?2 WHERE id = ?3",
                params![correction, now(), id],
            )
            .map_err(|e| format!("Could not save the playtime: {e}"))?;
        if changed == 0 {
            return Err("That game is not in the library.".into());
        }
        Ok(())
    }

    /// Copy the whole library to another file. One that is there already stays.
    pub fn copy_to(&self, file: &Path) -> Result<(), String> {
        if file.exists() {
            return Ok(());
        }
        self.lock()?
            .execute("VACUUM INTO ?1", params![file.to_string_lossy()])
            .map(|_| ())
            .map_err(|e| format!("Could not copy the library: {e}"))
    }

    /// Forget every game, and all their sessions with them.
    pub fn clear_library(&self) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM games", [])
            .map_err(|e| format!("Could not empty the library: {e}"))?;
        Ok(())
    }

    /// Every game id, for checking an import against what is already there.
    pub fn known_exe_paths(&self) -> Result<Vec<String>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare("SELECT exe_path FROM games WHERE exe_path IS NOT NULL")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    // -------------------------------------------------------------- the sessions

    /// Open a session, unless one is already running.
    ///
    /// Only ever one session at a time: two running clocks would fight over who
    /// gets the time.
    pub fn open_session(
        &self,
        game_id: &str,
        started_at: i64,
        category: &str,
    ) -> Result<i64, String> {
        let conn = self.lock()?;

        // A row can still be open from a run of the app that ended badly, or from
        // a game whose launcher handed off and which the player never stopped.
        // That time belongs to the game it was played on, so it is written down
        // before this new session starts rather than blocking the launch. Nobody
        // wants to be told they cannot play something because Orbit forgot to
        // stop counting yesterday's game.
        let leftover: Option<(i64, i64)> = conn
            .query_row(
                "SELECT id, started_at FROM sessions WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("Could not check for a running session: {e}"))?;
        if let Some((id, began)) = leftover {
            let secs = (started_at - began).max(0);
            conn.execute(
                "UPDATE sessions SET ended_at = ?2, duration_secs = ?3, ended_by = ?4 WHERE id = ?1",
                params![id, started_at, secs, ENDED_RECOVERED],
            )
            .map_err(|e| format!("Could not close the previous session: {e}"))?;
            log::info!("closed a session left open elsewhere, {secs}s counted");
        }
        ensure_playthrough(&conn, game_id, "")?;
        let category = if category.trim().is_empty() {
            "Main story"
        } else {
            category.trim()
        };
        conn.execute(
            "INSERT INTO sessions (game_id, started_at, last_seen, category, playthrough_id)
             VALUES (?1, ?2, ?2, ?3,
                     (SELECT id FROM playthroughs WHERE game_id = ?1 AND current = 1 LIMIT 1))",
            params![game_id, started_at, category],
        )
        .map_err(|e| format!("Could not start the session: {e}"))?;
        Ok(conn.last_insert_rowid())
    }

    /// Say that a session is still going, right now.
    ///
    /// Answers whether it is still open: once the row has been closed there is
    /// nothing left to keep alive, and whoever is calling this can stop.
    pub fn touch_session(&self, id: i64, at: i64) -> Result<bool, String> {
        let conn = self.lock()?;
        let changed = conn
            .execute(
                "UPDATE sessions SET last_seen = ?2 WHERE id = ?1 AND ended_at IS NULL",
                params![id, at],
            )
            .map_err(|e| format!("Could not record the heartbeat: {e}"))?;
        Ok(changed > 0)
    }

    /// Close a session and record why.
    pub fn close_session(&self, id: i64, ended_at: i64, ended_by: &str) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute(
            "UPDATE sessions
                SET ended_at      = ?1,
                    duration_secs = MAX(0, ?1 - started_at),
                    ended_by      = ?2
              WHERE id = ?3 AND ended_at IS NULL",
            params![ended_at, ended_by, id],
        )
        .map_err(|e| format!("Could not close the session: {e}"))?;
        Ok(())
    }

    /// The session that is open right now, if any.
    pub fn current_session(&self) -> Result<Option<SessionRow>, String> {
        let conn = self.lock()?;
        conn.query_row(
            r#"
                SELECT s.id, s.game_id, COALESCE(g.title, ''), s.started_at, s.ended_at,
                       s.duration_secs, s.category, s.note, s.manual, s.ended_by,
                       s.playthrough_id, COALESCE(p.name, '')
                  FROM sessions s
                  LEFT JOIN games g ON g.id = s.game_id
                  LEFT JOIN playthroughs p ON p.id = s.playthrough_id
                 WHERE s.ended_at IS NULL
                 ORDER BY s.id DESC LIMIT 1
                "#,
            [],
            session_from_row,
        )
        .optional()
        .map_err(|e| format!("Could not read the running session: {e}"))
    }

    /// Sessions newest first, a page at a time.
    pub fn list_sessions(
        &self,
        limit: i64,
        offset: i64,
        game_id: Option<&str>,
    ) -> Result<Vec<SessionRow>, String> {
        let conn = self.lock()?;
        let limit = limit.clamp(1, 500);
        let offset = offset.max(0);
        let mut stmt = conn
            .prepare(
                r#"
                SELECT s.id, s.game_id, COALESCE(g.title, ''), s.started_at, s.ended_at,
                       s.duration_secs, s.category, s.note, s.manual, s.ended_by,
                       s.playthrough_id, COALESCE(p.name, '')
                  FROM sessions s
                  LEFT JOIN games g ON g.id = s.game_id
                  LEFT JOIN playthroughs p ON p.id = s.playthrough_id
                 WHERE (?1 IS NULL OR s.game_id = ?1)
                 ORDER BY s.started_at DESC, s.id DESC
                 LIMIT ?2 OFFSET ?3
                "#,
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![game_id, limit, offset], session_from_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the sessions: {e}"))
    }

    pub fn count_sessions(&self, game_id: Option<&str>) -> Result<i64, String> {
        let conn = self.lock()?;
        conn.query_row(
            "SELECT COUNT(*) FROM sessions WHERE (?1 IS NULL OR game_id = ?1)",
            params![game_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("Could not count the sessions: {e}"))
    }

    /// Edit a finished session.
    ///
    /// Both halves of the time are editable: how long it ran, and when it
    /// started. The end time is derived from those two, so correcting either
    /// one keeps the session self-consistent.
    pub fn update_session(
        &self,
        id: i64,
        started_at: i64,
        duration_secs: i64,
        category: &str,
        note: &str,
    ) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute(
            "UPDATE sessions
                SET started_at     = ?1,
                    duration_secs = ?2,
                    ended_at      = CASE WHEN ended_at IS NULL
                                         THEN NULL
                                         ELSE ?1 + ?2 END,
                    category      = ?3,
                    note          = ?4
              WHERE id = ?5",
            params![
                started_at,
                duration_secs.max(0),
                if category.trim().is_empty() {
                    "Main story"
                } else {
                    category.trim()
                },
                note,
                id
            ],
        )
        .map_err(|e| format!("Could not edit that session: {e}"))?;
        Ok(())
    }

    pub fn delete_session(&self, id: i64) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM sessions WHERE id = ?1", params![id])
            .map_err(|e| format!("Could not remove that session: {e}"))?;
        Ok(())
    }

    // ----------------------------------------------------------- the game log

    /// A player's own note about a game, with the moment and the time it covers.
    pub fn list_game_logs(&self, game_id: &str) -> Result<Vec<GameLogRow>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT l.id, l.game_id, l.at, l.secs, l.note, l.details, l.created_at, COALESCE(g.title, ''),
                        l.playthrough_id, COALESCE(p.name, '')
                   FROM game_logs l
                   LEFT JOIN games g ON g.id = l.game_id
                   LEFT JOIN playthroughs p ON p.id = l.playthrough_id
                  WHERE l.game_id = ?1
                  ORDER BY l.position ASC, l.at DESC, l.id DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![game_id], log_from_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn add_game_log(
        &self,
        game_id: &str,
        at: i64,
        secs: i64,
        note: &str,
        details: &str,
    ) -> Result<GameLogRow, String> {
        // Checked before the lock is taken: `game` needs the same mutex, and a
        // guard cannot be taken twice.
        if self.game(game_id)?.is_none() {
            return Err("That game is not in the library.".into());
        }
        let conn = self.lock()?;
        ensure_playthrough(&conn, game_id, "")?;
        let playthrough_id: Option<String> = conn
            .query_row(
                "SELECT id FROM playthroughs WHERE game_id = ?1 AND current = 1 LIMIT 1",
                params![game_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Could not save that note: {e}"))?;
        conn.execute(
            "INSERT INTO game_logs (game_id, at, secs, note, details, created_at, position, playthrough_id) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, \
                     (SELECT COALESCE(MIN(position), 0) - 1 FROM game_logs WHERE game_id = ?1), ?7)",
            params![game_id, at, secs.max(0), note.trim(), details.trim(), now(), playthrough_id],
        )
        .map_err(|e| format!("Could not save that note: {e}"))?;
        let id = conn.last_insert_rowid();
        Ok(GameLogRow {
            id,
            game_id: game_id.to_string(),
            // The caller already knows which game this is.
            game_title: String::new(),
            at,
            secs: secs.max(0),
            note: note.trim().to_string(),
            details: details.trim().to_string(),
            created_at: now(),
            playthrough_id,
            playthrough_name: String::new(),
        })
    }

    /// Every note in the library, newest moment first.
    ///
    /// The Logs page shows all of them at once, so they arrive in one read with
    /// their game's title attached rather than as one query per game.
    pub fn list_all_logs(&self, limit: i64, offset: i64) -> Result<Vec<GameLogRow>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT l.id, l.game_id, l.at, l.secs, l.note, l.details, l.created_at, COALESCE(g.title, ''),
                        l.playthrough_id, COALESCE(p.name, '')
                   FROM game_logs l
                   LEFT JOIN games g ON g.id = l.game_id
                   LEFT JOIN playthroughs p ON p.id = l.playthrough_id
                  ORDER BY l.at DESC, l.id DESC
                  LIMIT ?1 OFFSET ?2",
            )
            .map_err(|e| format!("Could not read the logs: {e}"))?;
        let rows = stmt
            .query_map(params![limit.clamp(1, 5_000), offset.max(0)], log_from_row)
            .map_err(|e| format!("Could not read the logs: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read the logs: {e}"))
    }

    /// How many notes there are, for paging.
    pub fn count_logs(&self) -> Result<i64, String> {
        let conn = self.lock()?;
        conn.query_row("SELECT COUNT(*) FROM game_logs", [], |r| r.get(0))
            .map_err(|e| format!("Could not count the logs: {e}"))
    }

    /// Write the "Started playing" note the first time a game is ever launched.
    ///
    /// Called before the session row exists, which is what makes "first" mean
    /// first: a game the player has already played, or already written about,
    /// gets nothing. A failure here is never worth stopping a launch for, so the
    /// caller logs it and carries on.
    pub fn add_started_log_if_first(&self, game_id: &str, at: i64) -> Result<bool, String> {
        let conn = self.lock()?;
        ensure_playthrough(&conn, game_id, "")?;
        let written = conn
            .execute(
                "INSERT INTO game_logs (game_id, at, secs, note, created_at, position, playthrough_id)
                 SELECT ?1, ?2, 0, 'Started playing', ?2, 0,
                        (SELECT id FROM playthroughs WHERE game_id = ?1 AND current = 1 LIMIT 1)
                  WHERE NOT EXISTS (SELECT 1 FROM game_logs WHERE game_id = ?1)
                    AND NOT EXISTS (SELECT 1 FROM sessions WHERE game_id = ?1)",
                params![game_id, at],
            )
            .map_err(|e| format!("Could not write the first note: {e}"))?;
        Ok(written > 0)
    }

    /// Edit a note in place, so a date or a time can be corrected later.
    pub fn update_game_log(
        &self,
        id: i64,
        at: i64,
        secs: i64,
        note: &str,
        details: &str,
    ) -> Result<(), String> {
        let conn = self.lock()?;
        let changed = conn
            .execute(
                "UPDATE game_logs SET at = ?1, secs = ?2, note = ?3, details = ?4 WHERE id = ?5",
                params![at, secs.max(0), note.trim(), details.trim(), id],
            )
            .map_err(|e| format!("Could not edit that note: {e}"))?;
        if changed == 0 {
            return Err("That note is not in any log.".into());
        }
        Ok(())
    }

    /// Put one game's notes in the order they were dragged into.
    ///
    /// Only the ids that were sent are placed, in the order given, at 0, 1, 2
    /// and so on. Anything else is left alone, so a note written in another
    /// window is not swallowed by a drag that started before it existed.
    pub fn reorder_game_logs(&self, game_id: &str, ids: &[i64]) -> Result<(), String> {
        let mut conn = self.lock()?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Could not reorder the notes: {e}"))?;
        for (index, id) in ids.iter().enumerate() {
            tx.execute(
                "UPDATE game_logs SET position = ?1 WHERE id = ?2 AND game_id = ?3",
                params![index as i64, id, game_id],
            )
            .map_err(|e| format!("Could not reorder the notes: {e}"))?;
        }
        tx.commit()
            .map_err(|e| format!("Could not reorder the notes: {e}"))?;
        Ok(())
    }

    pub fn delete_game_log(&self, id: i64) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM game_logs WHERE id = ?1", params![id])
            .map_err(|e| format!("Could not remove that note: {e}"))?;
        Ok(())
    }

    /// Clear one game's Journal entries without touching its general notes.
    pub fn clear_game_logs(&self, game_id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM game_logs WHERE game_id = ?1", params![game_id])
            .map_err(|e| format!("Could not clear that game's log: {e}"))?;
        Ok(())
    }

    /// Remove one run's journal entries. Other runs, their notes, and sessions stay.
    ///
    /// An entry that was written before it had a run is shown on Main, or on the
    /// only run. Clearing that run takes those with it, or they would still be
    /// sitting in the list that was just cleared.
    pub fn clear_playthrough_logs(&self, game_id: &str, playthrough_id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        let (owner, name): (String, String) = conn
            .query_row(
                "SELECT game_id, name FROM playthroughs WHERE id = ?1",
                params![playthrough_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("Could not clear that playthrough: {e}"))?
            .ok_or_else(|| "That playthrough is not there.".to_string())?;
        if owner != game_id {
            return Err("That playthrough is not for this game.".into());
        }
        let runs: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM playthroughs WHERE game_id = ?1",
                params![game_id],
                |r| r.get(0),
            )
            .map_err(|e| format!("Could not clear that playthrough: {e}"))?;
        conn.execute(
            "DELETE FROM game_logs WHERE game_id = ?1 AND playthrough_id = ?2",
            params![game_id, playthrough_id],
        )
        .map_err(|e| format!("Could not clear that playthrough: {e}"))?;
        if name == "Main" || runs <= 1 {
            conn.execute(
                "DELETE FROM game_logs WHERE game_id = ?1 AND playthrough_id IS NULL",
                params![game_id],
            )
            .map_err(|e| format!("Could not clear that playthrough: {e}"))?;
        }
        Ok(())
    }

    /// The run each game is currently on.
    pub fn list_current_playthroughs(&self) -> Result<Vec<CurrentPlaythrough>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT p.game_id, p.id, p.name,
                        (SELECT COUNT(*) FROM playthroughs c WHERE c.game_id = p.game_id)
                   FROM playthroughs p
                  WHERE p.current = 1
                  ORDER BY p.game_id",
            )
            .map_err(|e| format!("Could not read playthroughs: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CurrentPlaythrough {
                    game_id: r.get(0)?,
                    id: r.get(1)?,
                    name: r.get(2)?,
                    runs: r.get(3)?,
                })
            })
            .map_err(|e| format!("Could not read playthroughs: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Could not read playthroughs: {e}"))
    }

    // --------------------------------------------------------- playthroughs

    /// Every run of one game, oldest first. The current one is the journal
    /// the editor is writing into.
    pub fn list_playthroughs(&self, game_id: &str) -> Result<Vec<PlaythroughRow>, String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare(
                "SELECT id, game_id, name, notes, current
                   FROM playthroughs
                  WHERE game_id = ?1
                  ORDER BY position ASC, created_at ASC, name COLLATE NOCASE ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![game_id], playthrough_from_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Start another run and switch to it. Its notes begin empty, so the new
    /// run does not inherit what was written about the previous one.
    pub fn add_playthrough(&self, game_id: &str, name: &str) -> Result<PlaythroughRow, String> {
        let name = clean_playthrough_name(name)?;
        if self.game(game_id)?.is_none() {
            return Err("That game is not in the library.".into());
        }
        let conn = self.lock()?;
        ensure_playthrough(&conn, game_id, "")?;
        if playthrough_name_taken(&conn, game_id, &name, None)? {
            return Err("This game already has a playthrough with that name.".into());
        }
        let id = fresh_playthrough_id();
        let position: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM playthroughs WHERE game_id = ?1",
                params![game_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE playthroughs SET current = 0 WHERE game_id = ?1",
            params![game_id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO playthroughs (id, game_id, name, notes, position, created_at, current)
             VALUES (?1, ?2, ?3, '', ?4, ?5, 1)",
            params![id, game_id, name, position, now()],
        )
        .map_err(|e| format!("Could not add that playthrough: {e}"))?;
        // The edit screen reads the game's notes. Those now belong to this run.
        conn.execute("UPDATE games SET notes = '' WHERE id = ?1", params![game_id])
            .map_err(|e| e.to_string())?;
        Ok(PlaythroughRow {
            id,
            game_id: game_id.to_string(),
            name,
            notes: String::new(),
            current: true,
        })
    }

    pub fn rename_playthrough(&self, id: &str, name: &str) -> Result<(), String> {
        let name = clean_playthrough_name(name)?;
        let conn = self.lock()?;
        let game_id: String = conn
            .query_row(
                "SELECT game_id FROM playthroughs WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "That playthrough is not there.".to_string())?;
        if playthrough_name_taken(&conn, &game_id, &name, Some(id))? {
            return Err("This game already has a playthrough with that name.".into());
        }
        conn.execute(
            "UPDATE playthroughs SET name = ?1 WHERE id = ?2",
            params![name, id],
        )
        .map_err(|e| format!("Could not rename that playthrough: {e}"))?;
        Ok(())
    }

    /// Remove a run, its journal entries, and its notes.
    ///
    /// Sessions are moved to the run that remains, so deleting a playthrough
    /// never throws away time that was already counted. The last run cannot
    /// be removed: a game always has somewhere for notes to live.
    pub fn delete_playthrough(&self, id: &str) -> Result<PlaythroughRow, String> {
        let conn = self.lock()?;
        let (game_id, was_current): (String, i64) = conn
            .query_row(
                "SELECT game_id, current FROM playthroughs WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "That playthrough is not there.".to_string())?;
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM playthroughs WHERE game_id = ?1",
                params![game_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        if count <= 1 {
            return Err("A game keeps at least one playthrough.".into());
        }
        let keep: String = conn
            .query_row(
                "SELECT id FROM playthroughs
                  WHERE game_id = ?1 AND id != ?2
                  ORDER BY current DESC, position ASC, created_at ASC
                  LIMIT 1",
                params![game_id, id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE sessions SET playthrough_id = ?1 WHERE playthrough_id = ?2",
            params![keep, id],
        )
        .map_err(|e| format!("Could not keep that playtime: {e}"))?;
        conn.execute("DELETE FROM game_logs WHERE playthrough_id = ?1", params![id])
            .map_err(|e| format!("Could not remove that playthrough: {e}"))?;
        conn.execute("DELETE FROM playthroughs WHERE id = ?1", params![id])
            .map_err(|e| format!("Could not remove that playthrough: {e}"))?;
        if was_current != 0 {
            conn.execute(
                "UPDATE playthroughs SET current = 1 WHERE id = ?1",
                params![keep],
            )
            .map_err(|e| e.to_string())?;
            conn.execute(
                "UPDATE games SET notes = (SELECT notes FROM playthroughs WHERE id = ?1) WHERE id = ?2",
                params![keep, game_id],
            )
            .map_err(|e| e.to_string())?;
        }
        read_playthrough(&conn, &keep)
    }

    /// Make this the run the journal and the notes box are writing into.
    pub fn set_current_playthrough(&self, id: &str) -> Result<PlaythroughRow, String> {
        let conn = self.lock()?;
        let row = read_playthrough(&conn, id)?;
        conn.execute(
            "UPDATE playthroughs SET current = 0 WHERE game_id = ?1",
            params![row.game_id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE playthroughs SET current = 1 WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE games SET notes = ?1 WHERE id = ?2",
            params![row.notes, row.game_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(PlaythroughRow { current: true, ..row })
    }

    /// Write notes onto one run.
    ///
    /// `playthrough_id` is the run the editor had open when the words were
    /// typed. Writing them onto "whatever is current now" would put one run's
    /// notes onto another if the player switched while a save was still going
    /// out. When the id is missing, the current run is the one the edit screen
    /// is looking at.
    pub fn write_playthrough_notes(
        &self,
        game_id: &str,
        playthrough_id: Option<&str>,
        notes: &str,
    ) -> Result<(), String> {
        let conn = self.lock()?;
        if let Some(id) = playthrough_id {
            let (owner, current): (String, i64) = conn
                .query_row(
                    "SELECT game_id, current FROM playthroughs WHERE id = ?1",
                    params![id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?
                .ok_or_else(|| "That playthrough is not there.".to_string())?;
            if owner != game_id {
                return Err("That playthrough is not for this game.".into());
            }
            conn.execute(
                "UPDATE playthroughs SET notes = ?1 WHERE id = ?2",
                params![notes, id],
            )
            .map_err(|e| format!("Could not save those notes: {e}"))?;
            if current != 0 {
                conn.execute(
                    "UPDATE games SET notes = ?1 WHERE id = ?2",
                    params![notes, game_id],
                )
                .map_err(|e| format!("Could not save those notes: {e}"))?;
            }
            return Ok(());
        }
        ensure_playthrough(&conn, game_id, notes)?;
        conn.execute(
            "UPDATE playthroughs SET notes = ?1 WHERE game_id = ?2 AND current = 1",
            params![notes, game_id],
        )
        .map_err(|e| format!("Could not save those notes: {e}"))?;
        conn.execute(
            "UPDATE games SET notes = ?1 WHERE id = ?2",
            params![notes, game_id],
        )
        .map_err(|e| format!("Could not save those notes: {e}"))?;
        Ok(())
    }

    /// Add a note under what is already there, with a blank line between them.
    pub(crate) fn join_notes(existing: &str, added: &str) -> String {
        let added = added.trim();
        let existing = existing.trim_end();
        if added.is_empty() {
            return existing.to_string();
        }
        if existing.is_empty() {
            return added.to_string();
        }
        format!("{existing}\n\n{added}")
    }

    /// Record time by hand, for playing on a console or a handheld.
    pub fn log_manual_session(
        &self,
        game_id: &str,
        started_at: i64,
        duration_secs: i64,
        category: &str,
        note: &str,
    ) -> Result<(), String> {
        if duration_secs <= 0 {
            return Err("Enter a duration greater than zero.".into());
        }
        let conn = self.lock()?;
        ensure_playthrough(&conn, game_id, "")?;
        conn.execute(
            "INSERT INTO sessions
                 (game_id, started_at, ended_at, duration_secs, category, note, manual, playthrough_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1,
                     (SELECT id FROM playthroughs WHERE game_id = ?1 AND current = 1 LIMIT 1))",
            params![
                game_id,
                started_at,
                started_at + duration_secs,
                duration_secs,
                if category.trim().is_empty() {
                    "Main story"
                } else {
                    category.trim()
                },
                note,
            ],
        )
        .map_err(|e| format!("Could not log that session: {e}"))?;
        Ok(())
    }

    // ------------------------------------------------------------- the numbers

    /// Library-wide totals.
    ///
    /// Sums each game's *effective* playtime rather than raw session seconds, so
    /// a game with a typed-in total is counted the way the player sees it.
    pub fn stats(&self) -> Result<Stats, String> {
        let games = self.list_games()?;
        let conn = self.lock()?;
        let (session_count, longest, first_play, session_secs, tracked): (
            i64,
            i64,
            Option<i64>,
            i64,
            i64,
        ) = conn
            .query_row(
                "SELECT COUNT(*), COALESCE(MAX(duration_secs), 0), MIN(started_at), \
                        COALESCE(SUM(duration_secs), 0), COUNT(DISTINCT game_id) \
                   FROM sessions",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .map_err(|e| format!("Could not total up the sessions: {e}"))?;
        let last_play: Option<i64> = conn
            .query_row(
                "SELECT MAX(COALESCE(ended_at, started_at)) FROM sessions",
                [],
                |r| r.get(0),
            )
            .map_err(|e| format!("Could not total up the sessions: {e}"))?;

        Ok(Stats {
            total_secs: games.iter().map(|g| g.play_secs).sum(),
            session_secs,
            // A game with sessions but no time left in them (a session that was
            // deleted, a stray zero) is still counted: the count answers "which
            // games have been played", not "which add up to more than zero".
            tracked_games: tracked,
            total_games: games.len() as i64,
            session_count,
            longest_secs: longest,
            first_play,
            last_play,
        })
    }
}

/// What the front end sends when saving a game. Anything it does not know about
/// is ignored rather than rejected.
#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GameWrite {
    pub id: String,
    pub title: String,
    pub exe_path: Option<String>,
    pub install_dir: Option<String>,
    pub size_bytes: Option<u64>,
    pub size_gb: Option<f64>,
    pub status: String,
    pub favorite: bool,
    pub manual_play_secs: i64,
    pub cover_path: Option<String>,
    pub launch: Option<Value>,
    pub meta: Option<Value>,
    pub hltb: Option<Value>,
    /// Programs to start alongside the game, in the order they were added.
    #[serde(default)]
    pub companions: Vec<Companion>,
    pub notes: String,
    pub hue: i64,
    /// Meant to be played rather than installed here.
    #[serde(default)]
    pub planned: bool,
    /// Added to the library by hand, with nothing to point at yet.
    #[serde(default)]
    pub in_library: bool,
    /// Kept out of the library without being removed from it.
    #[serde(default)]
    pub hidden: bool,
    /// Half stars, 1 to 10, or 0 for none.
    #[serde(default)]
    pub my_rating: i64,
    #[serde(default)]
    pub review: String,
    /// Read from Steam, with the ones the player has ticked kept as they are.
    #[serde(default)]
    pub achievements: Vec<Value>,
}

fn add_column(conn: &Connection, table: &str, column: &str, ddl: &str) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| format!("Could not read the library layout: {e}"))?;
    let names = stmt
        .query_map([], |r| r.get::<_, String>(1))
        .map_err(|e| format!("Could not read the library layout: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Could not read the library layout: {e}"))?;
    if names.iter().any(|name| name == column) {
        return Ok(());
    }
    conn.execute(ddl, [])
        .map_err(|e| format!("Could not add {table}.{column}: {e}"))?;
    Ok(())
}

fn fresh_playthrough_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(1);
    format!("pt-{}-{}", now(), N.fetch_add(1, Ordering::Relaxed))
}

fn clean_playthrough_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("A playthrough needs a name.".into());
    }
    if name.chars().count() > 80 {
        return Err("That name is too long.".into());
    }
    Ok(name.to_string())
}

fn ensure_playthrough(conn: &Connection, game_id: &str, notes: &str) -> Result<(), String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM playthroughs WHERE game_id = ?1",
            params![game_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if count > 0 {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO playthroughs (id, game_id, name, notes, position, created_at, current)
         VALUES (?1, ?2, 'Main', ?3, 0, ?4, 1)",
        params![fresh_playthrough_id(), game_id, notes, now()],
    )
    .map_err(|e| format!("Could not start a playthrough: {e}"))?;
    Ok(())
}

fn playthrough_name_taken(
    conn: &Connection,
    game_id: &str,
    name: &str,
    except: Option<&str>,
) -> Result<bool, String> {
    // Compared in Rust so a name with an accent matches regardless of SQLite's
    // ASCII-only lower().
    let wanted = name.trim().to_lowercase();
    let except = except.unwrap_or("");
    let mut stmt = conn
        .prepare("SELECT id, name FROM playthroughs WHERE game_id = ?1")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![game_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    for row in rows {
        let (id, existing) = row.map_err(|e| e.to_string())?;
        if id != except && existing.trim().to_lowercase() == wanted {
            return Ok(true);
        }
    }
    Ok(false)
}

fn read_playthrough(conn: &Connection, id: &str) -> Result<PlaythroughRow, String> {
    conn.query_row(
        "SELECT id, game_id, name, notes, current FROM playthroughs WHERE id = ?1",
        params![id],
        playthrough_from_row,
    )
    .optional()
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "That playthrough is not there.".to_string())
}

fn playthrough_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<PlaythroughRow> {
    Ok(PlaythroughRow {
        id: r.get(0)?,
        game_id: r.get(1)?,
        name: r.get(2)?,
        notes: r.get(3)?,
        current: r.get::<_, i64>(4)? != 0,
    })
}

fn log_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<GameLogRow> {
    Ok(GameLogRow {
        id: r.get(0)?,
        game_id: r.get(1)?,
        at: r.get(2)?,
        secs: r.get(3)?,
        note: r.get(4)?,
        details: r.get(5)?,
        created_at: r.get(6)?,
        game_title: r.get(7)?,
        playthrough_id: r.get(8)?,
        playthrough_name: r.get(9)?,
    })
}

fn session_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<SessionRow> {
    Ok(SessionRow {
        id: r.get(0)?,
        game_id: r.get(1)?,
        game_title: r.get(2)?,
        started_at: r.get(3)?,
        ended_at: r.get(4)?,
        duration_secs: r.get(5)?,
        category: r.get(6)?,
        note: r.get(7)?,
        manual: r.get::<_, i64>(8)? != 0,
        ended_by: r.get(9)?,
        playthrough_id: r.get(10)?,
        playthrough_name: r.get(11)?,
    })
}

fn json(value: &Value) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "null".to_string())
}

/// Read a JSON array column as typed rows.
///
/// A column that is missing, empty or unreadable reads as no rows at all: a
/// game with damaged side data is still a game worth launching.
fn parse_vec<T: serde::de::DeserializeOwned>(text: Option<&str>) -> Vec<T> {
    text.and_then(|t| serde_json::from_str::<Vec<T>>(t).ok())
        .unwrap_or_default()
}

fn parse(text: Option<&str>, fallback: &str) -> Value {
    text.and_then(|t| serde_json::from_str(t).ok())
        .unwrap_or_else(|| serde_json::from_str(fallback).unwrap_or(Value::Null))
}

/// Format Unix seconds as an ISO 8601 timestamp, the shape the UI already uses.
pub fn iso8601(unix: i64) -> String {
    let days = unix.div_euclid(86_400);
    let secs_of_day = unix.rem_euclid(86_400);
    // Days since 1970-01-01 to a civil (year, month, day). Howard Hinnant's
    // algorithm, which is exact for every date this century will produce.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.000Z",
        y,
        m,
        d,
        secs_of_day / 3_600,
        (secs_of_day % 3_600) / 60,
        secs_of_day % 60
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_rating_and_review_survive_other_edits_and_reach_an_older_library() {
        let db = Db::open_memory().unwrap();
        {
            let conn = db.lock().unwrap();
            conn.execute_batch(
                "ALTER TABLE games DROP COLUMN my_rating;
                 ALTER TABLE games DROP COLUMN review;
                 PRAGMA user_version = 9;",
            )
            .unwrap();
            Db::migrate(&conn).unwrap();
        }
        let mut row = game("g1", "Hades");
        db.upsert_game(&row).unwrap();
        assert_eq!(db.game("g1").unwrap().unwrap().my_rating, 0);
        row.my_rating = 9;
        row.review = "One more run.".into();
        db.upsert_game(&row).unwrap();
        let read = db.game("g1").unwrap().unwrap();
        assert_eq!((read.my_rating, read.review.as_str()), (9, "One more run."));
    }

    fn game(id: &str, title: &str) -> GameWrite {
        GameWrite {
            id: id.into(),
            title: title.into(),
            status: "backlog".into(),
            ..Default::default()
        }
    }

    #[test]
    fn schema_six_log_rows_migrate_with_empty_details() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE game_logs (
                id INTEGER PRIMARY KEY,
                game_id TEXT NOT NULL,
                at INTEGER NOT NULL,
                secs INTEGER NOT NULL DEFAULT 0,
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                position INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO game_logs (id, game_id, at, secs, note, created_at, position)
            VALUES (1, 'g1', 100, 60, 'finished the story', 101, 0);",
        )
        .unwrap();

        Db::upgrade_to_7(&conn).unwrap();
        let (note, details): (String, String) = conn
            .query_row("SELECT note, details FROM game_logs WHERE id = 1", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!(note, "finished the story");
        assert!(details.is_empty());
    }

    #[test]
    fn timestamps_come_back_as_iso() {
        assert_eq!(iso8601(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso8601(1_700_000_000), "2023-11-14T22:13:20.000Z");
    }

    #[test]
    fn clearing_game_logs_keeps_notes_and_other_games_logs() {
        let db = Db::open_memory().unwrap();
        let mut first = game("g1", "Hades");
        first.notes = "Keep this separate note".into();
        db.upsert_game(&first).unwrap();
        db.upsert_game(&game("g2", "Celeste")).unwrap();
        db.add_game_log("g1", 1_700_000_000, 0, "Finished the story", "").unwrap();
        db.add_game_log("g2", 1_700_000_100, 0, "Found the summit", "").unwrap();

        db.clear_game_logs("g1").unwrap();

        assert!(db.list_game_logs("g1").unwrap().is_empty());
        assert_eq!(db.list_game_logs("g2").unwrap().len(), 1);
        assert_eq!(db.game("g1").unwrap().unwrap().notes, "Keep this separate note");
    }

    #[test]
    fn a_game_survives_a_round_trip() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let games = db.list_games().unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].title, "Hades");
        assert_eq!(games[0].play_secs, 0);
    }

    #[test]
    fn opening_a_library_twice_changes_nothing() {
        let dir = std::env::temp_dir().join("orbit-tauri-migrate");
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("orbit.db");
        {
            let db = Db::open(&path).unwrap();
            db.upsert_game(&game("g1", "Hades")).unwrap();
        }
        // Re-opening must not wipe or duplicate anything.
        let db = Db::open(&path).unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        assert_eq!(db.list_games().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn playtime_is_the_sum_of_sessions() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let first = db.open_session("g1", 1_000, "Main story").unwrap();
        db.close_session(first, 1_000 + 3_600, ENDED_MANUAL)
            .unwrap();
        let second = db.open_session("g1", 10_000, "DLC").unwrap();
        db.close_session(second, 10_000 + 1_800, ENDED_PROCESS)
            .unwrap();

        let g = &db.list_games().unwrap()[0];
        assert_eq!(g.play_secs, 5_400);
        assert_eq!(g.session_count, 2);
        assert_eq!(g.longest_secs, 3_600);
        assert!(!g.running);
    }

    #[test]
    fn time_played_away_from_orbit_adds_to_the_sessions() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let id = db.open_session("g1", 1_000, "Main story").unwrap();
        db.close_session(id, 1_060, ENDED_MANUAL).unwrap();

        let mut g = game("g1", "Hades");
        g.manual_play_secs = 7_200;
        db.upsert_game(&g).unwrap();

        // One minute of sessions plus two hours typed in. This used to report
        // the two hours on their own, quietly dropping the session.
        assert_eq!(db.list_games().unwrap()[0].play_secs, 7_260);
        // The library total agrees with the rows, which is what the old app
        // managed to get wrong.
        assert_eq!(db.stats().unwrap().total_secs, 7_260);
    }

    #[test]
    fn setting_a_total_keeps_the_sessions_and_clears_the_correction() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let id = db.open_session("g1", 1_000, "Main story").unwrap();
        db.close_session(id, 1_600, ENDED_MANUAL).unwrap();

        // Ten minutes of sessions, then a total of two hours.
        db.set_playtime("g1", 7_200).unwrap();
        let g = &db.list_games().unwrap()[0];
        assert_eq!(g.play_secs, 7_200);
        assert_eq!(g.manual_play_secs, 6_600);

        // Asking for exactly what the sessions hold clears the correction rather
        // than leaving 22 hours behind.
        db.set_playtime("g1", 600).unwrap();
        let g = &db.list_games().unwrap()[0];
        assert_eq!(g.play_secs, 600);
        assert_eq!(g.manual_play_secs, 0);

        // Below the real sessions is refused, because they are the record.
        assert!(db.set_playtime("g1", 60).is_err());
        assert_eq!(db.list_games().unwrap()[0].play_secs, 600);
    }

    #[test]
    fn a_session_can_be_moved_and_reshaped() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        db.log_manual_session("g1", 1_700_000_000, 3600, "Main story", "runs 1-4")
            .unwrap();

        let s = db.list_sessions(10, 0, Some("g1")).unwrap().pop().unwrap();
        assert_eq!(s.started_at, 1_700_000_000);
        assert_eq!(s.ended_at, Some(1_700_003_600));

        // Correcting the length alone keeps the end where it should be.
        db.update_session(s.id, 1_700_000_000, 5400, "Main story", "runs 1-4")
            .unwrap();
        let s = db.list_sessions(10, 0, Some("g1")).unwrap().pop().unwrap();
        assert_eq!(s.duration_secs, 5400);
        assert_eq!(s.ended_at, Some(1_700_005_400));

        // And correcting the day it happened moves the whole thing.
        db.update_session(s.id, 1_702_000_000, 5400, "DLC", "New Game+")
            .unwrap();
        let s = db.list_sessions(10, 0, Some("g1")).unwrap().pop().unwrap();
        assert_eq!(s.started_at, 1_702_000_000);
        assert_eq!(s.ended_at, Some(1_702_005_400));
        assert_eq!(s.category, "DLC");
        assert_eq!(s.note, "New Game+");
    }

    #[test]
    fn a_players_notes_are_their_own_record() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hollow Knight")).unwrap();

        // "10h 08-12-26 finished main story" and "2h 10-12-26 DLC completed".
        let a = db
            .add_game_log("g1", 1_700_000_000, 36_000, "finished main story", "Final route after the credits.")
            .unwrap();
        let b = db
            .add_game_log("g1", 1_700_086_400, 7_200, "DLC completed", "Found every hidden shrine.")
            .unwrap();
        assert_ne!(a.id, b.id);

        // Newest first, which is the order the screen reads in.
        let logs = db.list_game_logs("g1").unwrap();
        assert_eq!(logs.len(), 2);
        assert_eq!(logs[0].note, "DLC completed");
        assert_eq!(logs[0].secs, 7_200);
        assert_eq!(logs[0].details, "Found every hidden shrine.");
        assert_eq!(logs.iter().map(|l| l.secs).sum::<i64>(), 43_200);

        // A date or a time can be corrected afterwards.
        db.update_game_log(
            a.id,
            1_700_100_000,
            39_600,
            "finished main story (real)",
            "Got the true ending after the optional area.",
        )
        .unwrap();
        let logs = db.list_game_logs("g1").unwrap();
        let edited = logs.iter().find(|l| l.id == a.id).unwrap();
        assert_eq!(edited.at, 1_700_100_000);
        assert_eq!(edited.secs, 39_600);
        assert_eq!(edited.note, "finished main story (real)");
        assert_eq!(edited.details, "Got the true ending after the optional area.");
        assert_eq!(
            db.list_game_logs("g1")
                .unwrap()
                .iter()
                .map(|l| l.secs)
                .sum::<i64>(),
            46_800
        );

        db.delete_game_log(b.id).unwrap();
        assert_eq!(db.list_game_logs("g1").unwrap().len(), 1);
        assert!(db.update_game_log(9_999, 1, 1, "gone", "").is_err());
    }

    #[test]
    fn notes_go_when_the_game_does() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hollow Knight")).unwrap();
        db.add_game_log("g1", 1_700_000_000, 60, "kept", "").unwrap();
        db.delete_game("g1").unwrap();
        assert!(db.list_game_logs("g1").unwrap().is_empty());
        assert!(db.add_game_log("g1", 1_700_000_000, 60, "orphan", "").is_err());
    }

    #[test]
    fn a_new_session_takes_over_from_one_left_open() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        db.upsert_game(&game("g2", "Hollow Knight")).unwrap();
        let first = db.open_session("g1", 1_000, "Main story").unwrap();
        // Not an error: the row left open is closed with the time it was open,
        // and the new session starts. Being told you cannot play because Orbit
        // forgot to stop counting an earlier game is not a thing to build.
        let second = db.open_session("g2", 1_900, "Main story").unwrap();
        assert_ne!(first, second);

        let rows = db.list_sessions(10, 0, None).unwrap();
        let closed = rows.iter().find(|r| r.id == first).unwrap();
        assert_eq!(closed.ended_by.as_deref(), Some(ENDED_RECOVERED));
        assert_eq!(closed.duration_secs, 900);
        assert_eq!(db.current_session().unwrap().unwrap().id, second);
    }

    #[test]
    fn a_session_left_open_keeps_the_time_it_was_last_seen() {
        let dir = std::env::temp_dir().join("orbit-tauri-resume");
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("orbit.db");
        {
            let db = Db::open(&path).unwrap();
            db.upsert_game(&game("g1", "Hades")).unwrap();
            let id = db.open_session("g1", now() - 600, "Main story").unwrap();
            // The app was alive for five minutes of it, and said so.
            db.touch_session(id, now() - 300).unwrap();
            // No close: the app was killed, or a launcher handed the game off.
        }
        let db = Db::open(&path).unwrap();
        // Nothing is presented as still running, and the five minutes between
        // the start and the last heartbeat are the player's rather than lost.
        assert!(db.current_session().unwrap().is_none());
        let rows = db.list_sessions(10, 0, None).unwrap();
        assert_eq!(rows[0].game_title, "Hades");
        assert_eq!(rows[0].ended_by.as_deref(), Some(ENDED_RECOVERED));
        assert_eq!(rows[0].duration_secs, 300);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_planned_game_and_its_ticks_survive_a_round_trip() {
        let db = Db::open_memory().unwrap();
        let mut g1 = game("g1", "Hades");
        g1.planned = true;
        g1.achievements = vec![serde_json::json!({ "id": "WAKE_UP", "unlocked": true })];
        db.upsert_game(&g1).unwrap();

        let rows = db.list_games().unwrap();
        assert!(rows[0].planned);
        assert_eq!(rows[0].achievements[0]["id"], "WAKE_UP");
        assert_eq!(rows[0].achievements[0]["unlocked"], true);
    }

    #[test]
    fn logs_keep_the_order_they_were_arranged_into() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let a = db.add_game_log("g1", 1_000, 60, "started", "").unwrap().id;
        let b = db.add_game_log("g1", 2_000, 60, "beat the boss", "").unwrap().id;
        let c = db.add_game_log("g1", 3_000, 60, "finished", "").unwrap().id;

        // The latest one written is read first.
        let rows = db.list_game_logs("g1").unwrap();
        assert_eq!(rows[0].note, "finished");

        // An arrangement the player made is kept, entry by entry.
        db.reorder_game_logs("g1", &[a, c, b]).unwrap();
        let rows = db.list_game_logs("g1").unwrap();
        let order: Vec<&str> = rows.iter().map(|r| r.note.as_str()).collect();
        assert_eq!(order, vec!["started", "finished", "beat the boss"]);
    }

    #[test]
    fn an_open_session_is_reported_and_never_left_behind() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let id = db.open_session("g1", 1_000, "Main story").unwrap();
        let open = db.current_session().unwrap().unwrap();
        assert_eq!(open.id, id);
        assert_eq!(open.game_title, "Hades");
        assert!(db.list_games().unwrap()[0].running);
    }

    #[test]
    fn a_crash_does_not_leave_an_unclosable_session() {
        let dir = std::env::temp_dir().join("orbit-tauri-recover");
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("orbit.db");
        {
            let db = Db::open(&path).unwrap();
            db.upsert_game(&game("g1", "Hades")).unwrap();
            db.open_session("g1", 1_000, "Main story").unwrap();
            // No close: as if the app was killed here.
        }
        let db = Db::open(&path).unwrap();
        assert!(db.current_session().unwrap().is_none());
        let rows = db.list_sessions(50, 0, None).unwrap();
        assert_eq!(rows[0].ended_by, Some(ENDED_RECOVERED.to_string()));
        // And a new session can start.
        assert!(db.open_session("g1", 5_000, "Main story").is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn deleting_a_game_takes_its_sessions_with_it() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        let id = db.open_session("g1", 1_000, "Main story").unwrap();
        db.close_session(id, 2_000, ENDED_MANUAL).unwrap();
        db.delete_game("g1").unwrap();
        assert!(db.list_games().unwrap().is_empty());
        assert_eq!(db.count_sessions(None).unwrap(), 0);
    }

    #[test]
    fn sessions_are_paged_newest_first() {
        let db = Db::open_memory().unwrap();
        db.upsert_game(&game("g1", "Hades")).unwrap();
        for i in 0..5 {
            let id = db
                .open_session("g1", 1_000 + i * 10_000, "Main story")
                .unwrap();
            db.close_session(id, 1_000 + i * 10_000 + 600, ENDED_MANUAL)
                .unwrap();
        }
        let page = db.list_sessions(2, 0, None).unwrap();
        assert_eq!(page.len(), 2);
        assert!(page[0].started_at > page[1].started_at);
        assert_eq!(db.count_sessions(None).unwrap(), 5);
        let next = db.list_sessions(2, 2, None).unwrap();
        assert!(page[1].started_at > next[0].started_at);
    }

    #[test]
    fn a_game_needs_a_title() {
        let db = Db::open_memory().unwrap();
        assert!(db.upsert_game(&game("", "Hades")).is_err());
        assert!(db.upsert_game(&game("g1", "   ")).is_err());
    }

    #[test]
    fn a_second_playthrough_keeps_its_own_notes_and_journal() {
        let db = Db::open_memory().unwrap();
        let mut first = game("g1", "Hades");
        first.notes = "Ares build".into();
        db.upsert_game(&first).unwrap();

        let runs = db.list_playthroughs("g1").unwrap();
        assert_eq!(runs.len(), 1);
        assert_eq!(runs[0].name, "Main");
        assert_eq!(runs[0].notes, "Ares build");
        assert!(runs[0].current);

        let log = db
            .add_game_log("g1", 1_700_000_000, 0, "beat Hades", "")
            .unwrap();
        assert_eq!(log.playthrough_id.as_deref(), Some(runs[0].id.as_str()));

        let second = db.add_playthrough("g1", "Fresh file").unwrap();
        assert!(second.current);
        assert!(second.notes.is_empty());
        assert_eq!(db.game("g1").unwrap().unwrap().notes, "");

        db.write_playthrough_notes("g1", Some(&second.id), "no heat")
            .unwrap();
        db.add_game_log("g1", 1_700_000_100, 0, "first clear", "")
            .unwrap();
        let sid = db.open_session("g1", 5_000, "Main story").unwrap();
        db.close_session(sid, 5_600, ENDED_MANUAL).unwrap();

        let logs = db.list_game_logs("g1").unwrap();
        let main_logs: Vec<_> = logs
            .iter()
            .filter(|row| row.playthrough_id.as_deref() == Some(runs[0].id.as_str()))
            .collect();
        let fresh_logs: Vec<_> = logs
            .iter()
            .filter(|row| row.playthrough_id.as_deref() == Some(second.id.as_str()))
            .collect();
        assert_eq!(main_logs.len(), 1);
        assert_eq!(fresh_logs.len(), 1);
        assert_eq!(fresh_logs[0].note, "first clear");
        let main = db
            .list_playthroughs("g1")
            .unwrap()
            .into_iter()
            .find(|row| row.name == "Main")
            .unwrap();
        assert_eq!(main.notes, "Ares build");
        let session = db
            .list_sessions(10, 0, Some("g1"))
            .unwrap()
            .into_iter()
            .find(|row| row.id == sid)
            .unwrap();
        assert_eq!(session.playthrough_id.as_deref(), Some(second.id.as_str()));

        let kept = db.delete_playthrough(&second.id).unwrap();
        assert_eq!(kept.name, "Main");
        assert_eq!(db.list_playthroughs("g1").unwrap().len(), 1);
        assert_eq!(db.list_game_logs("g1").unwrap().len(), 1);
        let session = db
            .list_sessions(10, 0, Some("g1"))
            .unwrap()
            .into_iter()
            .find(|row| row.id == sid)
            .unwrap();
        assert_eq!(session.playthrough_id.as_deref(), Some(kept.id.as_str()));
        assert!(db.delete_playthrough(&kept.id).is_err());
    }

    #[test]
    fn clearing_one_playthrough_leaves_the_other() {
        let db = Db::open_memory().unwrap();
        let mut first = game("g1", "Hades");
        first.notes = "Ares build".into();
        db.upsert_game(&first).unwrap();
        let main = db.list_playthroughs("g1").unwrap().into_iter().next().unwrap();
        db.add_game_log("g1", 1_700_000_000, 0, "beat Hades", "")
            .unwrap();
        let second = db.add_playthrough("g1", "Fresh file").unwrap();
        db.write_playthrough_notes("g1", Some(&second.id), "no heat")
            .unwrap();
        db.add_game_log("g1", 1_700_000_100, 0, "first clear", "")
            .unwrap();

        let current = db.list_current_playthroughs().unwrap();
        assert!(current.iter().any(|row| {
            row.game_id == "g1" && row.id == second.id && row.name == "Fresh file" && row.runs == 2
        }));

        db.clear_playthrough_logs("g1", &second.id).unwrap();
        let logs = db.list_game_logs("g1").unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].note, "beat Hades");
        let runs = db.list_playthroughs("g1").unwrap();
        assert_eq!(runs.iter().find(|row| row.id == second.id).unwrap().notes, "no heat");
        assert_eq!(runs.iter().find(|row| row.id == main.id).unwrap().notes, "Ares build");

        db.write_playthrough_notes("g1", Some(&second.id), "").unwrap();
        let runs = db.list_playthroughs("g1").unwrap();
        assert!(runs.iter().find(|row| row.id == second.id).unwrap().notes.is_empty());
        assert_eq!(runs.iter().find(|row| row.id == main.id).unwrap().notes, "Ares build");
        // Fresh file is the current run, so the game's own notes follow it.
        assert_eq!(db.game("g1").unwrap().unwrap().notes, "");

        db.add_game_log("g1", 1_700_000_200, 0, "still on fresh", "")
            .unwrap();
        db.clear_playthrough_logs("g1", &main.id).unwrap();
        let logs = db.list_game_logs("g1").unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].note, "still on fresh");
        assert!(db.clear_playthrough_logs("g2", &second.id).is_err());
    }

    #[test]
    fn a_note_is_added_under_what_was_already_written() {
        assert_eq!(Db::join_notes("", "  boss door  "), "boss door");
        assert_eq!(Db::join_notes("Ares build\n", "died at the door"), "Ares build\n\ndied at the door");
        assert_eq!(Db::join_notes("kept", "   "), "kept");
    }
}
