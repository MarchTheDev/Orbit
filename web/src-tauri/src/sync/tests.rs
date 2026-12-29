//! Two or three PCs in temporary folders, sharing one more.

use super::saves::{Keep, Moved, Places, SavedGame};
use super::*;
use crate::db::GameWrite;

const ALL: Travels = Travels { games: true, sessions: true, ratings: true, journal: true, lists: true, settings: true };

struct Pc {
    data: PathBuf,
    db: Db,
    place: PathBuf,
}

struct House(PathBuf);
impl House {
    fn new(name: &str) -> Self {
        let root = std::env::temp_dir().join(format!("orbit-sync-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("shared")).unwrap();
        House(root)
    }
    fn pc(&self, name: &str) -> Pc {
        let data = self.0.join(name);
        std::fs::create_dir_all(&data).unwrap();
        Pc { db: Db::open(&data.join("library.db")).unwrap(), data, place: self.0.join("shared") }
    }
}
impl Drop for House {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

impl Pc {
    fn sync_with(&self, travels: Travels, extras: &Extras) -> Outcome {
        // Two changes in the same millisecond have no order.
        std::thread::sleep(std::time::Duration::from_millis(3));
        let name = self.data.file_name().unwrap().to_string_lossy().into_owned();
        library(&self.data, &self.db, &self.place, &name, travels, extras).unwrap()
    }
    fn sync(&self) -> Outcome {
        self.sync_with(ALL, &Extras::default())
    }
    fn add(&self, id: &str, title: &str, change: impl FnOnce(&mut serde_json::Value)) {
        let mut game = serde_json::json!({
            "id": id, "title": title, "status": "backlog", "favorite": false, "manualPlaySecs": 0, "notes": "", "hue": 1, "inLibrary": true,
            "launch": { "kind": "none" },
        });
        change(&mut game);
        self.db.upsert_game(&serde_json::from_value::<GameWrite>(game).unwrap()).unwrap();
    }
    fn game(&self, title: &str) -> crate::db::GameRow {
        self.db.list_games().unwrap().into_iter().find(|game| game.title == title).unwrap_or_else(|| panic!("no {title}"))
    }
}

#[test]
fn a_library_reaches_the_other_pc_whole() {
    let house = House::new("whole");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Hades", |game| {
        game["status"] = "playing".into();
        game["myRating"] = 9.into();
        game["review"] = "Quick and mean.".into();
        game["favorite"] = true.into();
        game["launch"] = serde_json::json!({ "kind": "steam", "appId": 1145360 });
    });
    desk.db.log_manual_session("a", 1_000, 600, "Main story", "first run").unwrap();
    desk.db.write_playthrough_notes("a", None, "Try the bow").unwrap();
    desk.db.add_game_log("a", 2_000, 60, "Met Megaera", "").unwrap();
    desk.sync();
    let outcome = deck.sync();
    assert_eq!((outcome.brought.games, outcome.brought.sessions), (1, 1));
    assert_eq!(outcome.devices.len(), 2);

    let game = deck.game("Hades");
    assert_eq!((game.status.as_str(), game.my_rating, game.favorite, game.play_secs), ("playing", 9, true, 600));
    assert_eq!((game.review.as_str(), game.notes.as_str()), ("Quick and mean.", "Try the bow"));
    assert_eq!(game.launch["appId"], 1145360);
    assert_eq!(deck.db.list_game_logs(&game.id).unwrap()[0].note, "Met Megaera");
    assert_eq!(deck.db.list_playthroughs(&game.id).unwrap().len(), 1);

    // Nothing is new after that, on either side.
    for pc in [&deck, &desk, &deck] {
        assert_eq!(pc.sync().brought, library::Brought::default());
    }
}

#[test]
fn both_pcs_keep_their_time_and_the_later_change_wins() {
    let house = House::new("both");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Celeste", |game| game["myRating"] = 8.into());
    deck.add("b", "CELESTE", |_| {});
    desk.db.log_manual_session("a", 1_000, 100, "", "").unwrap();
    deck.db.log_manual_session("b", 5_000, 50, "", "").unwrap();
    for pc in [&desk, &deck, &desk] {
        pc.sync();
    }
    // One game, both sessions, and no rating is not a vote against the one given.
    assert_eq!(deck.db.list_games().unwrap().len(), 1);
    assert_eq!((desk.game("Celeste").play_secs, deck.game("CELESTE").play_secs), (150, 150));
    assert_eq!(deck.game("CELESTE").my_rating, 8);

    deck.add("b", "CELESTE", |game| game["myRating"] = 10.into());
    deck.sync();
    desk.sync();
    assert_eq!(desk.game("Celeste").my_rating, 10);
    // Taking a rating back travels as well.
    desk.add("a", "Celeste", |_| {});
    desk.sync();
    deck.sync();
    assert_eq!(deck.game("CELESTE").my_rating, 0);
}

#[test]
fn words_written_on_both_are_both_kept() {
    let house = House::new("words");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Tunic", |game| game["notes"] = "Look behind the shop".into());
    deck.add("b", "Tunic", |game| game["notes"] = "Page 12 is a map".into());
    for pc in [&desk, &deck, &desk] {
        pc.sync();
    }
    let notes = desk.game("Tunic").notes;
    assert!(notes.contains("Look behind the shop") && notes.contains("Page 12 is a map"), "{notes}");
    assert_eq!(notes, deck.game("Tunic").notes);
    assert_eq!(deck.sync().brought.journal, 0);
}

#[test]
fn a_removed_session_stays_removed_and_a_removed_game_keeps_its_time_elsewhere() {
    let house = House::new("removed");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Inside", |_| {});
    desk.db.log_manual_session("a", 1_000, 100, "", "").unwrap();
    desk.db.log_manual_session("a", 9_000, 40, "", "").unwrap();
    desk.sync();
    deck.sync();

    let id = deck.game("Inside").id;
    let short = deck.db.list_sessions(10, 0, Some(&id)).unwrap().into_iter().find(|session| session.duration_secs == 40).unwrap();
    deck.db.delete_session(short.id).unwrap();
    deck.sync();
    desk.sync();
    deck.sync();
    assert_eq!((desk.game("Inside").play_secs, deck.game("Inside").play_secs), (100, 100));

    // Off this PC is not off the other one, and it does not come back by itself.
    deck.db.delete_game(&id).unwrap();
    for pc in [&deck, &desk, &deck] {
        pc.sync();
    }
    assert!(deck.db.list_games().unwrap().is_empty());
    assert_eq!(desk.game("Inside").play_secs, 100);
    // Starting over is a way back in. So is adding it again by hand.
    start_over(&deck.data).unwrap();
    deck.sync();
    assert_eq!(deck.game("Inside").play_secs, 100);
    deck.db.delete_game(&deck.game("Inside").id).unwrap();
    deck.sync();
    deck.add("new", "Inside", |_| {});
    deck.sync();
    assert_eq!(deck.game("Inside").play_secs, 100);
}

#[test]
fn a_game_added_again_between_two_syncs_keeps_its_time() {
    let house = House::new("again");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Fez", |_| {});
    desk.db.log_manual_session("a", 1_000, 100, "", "").unwrap();
    desk.sync();
    deck.sync();
    desk.db.delete_game("a").unwrap();
    desk.add("b", "Fez", |_| {});
    desk.sync();
    deck.sync();
    assert_eq!((desk.game("Fez").play_secs, deck.game("Fez").play_secs), (100, 100));
}

#[test]
fn the_same_game_under_two_names_is_one_game() {
    let house = House::new("names");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    let steam = |game: &mut serde_json::Value| game["launch"] = serde_json::json!({ "kind": "steam", "appId": 7 });
    desk.add("a", "The Witcher 3: Wild Hunt", steam);
    deck.add("b", "Witcher III", steam);
    desk.db.log_manual_session("a", 1_000, 100, "", "").unwrap();
    deck.db.log_manual_session("b", 3_000, 10, "", "").unwrap();
    for pc in [&desk, &deck, &desk, &deck] {
        pc.sync();
    }
    assert_eq!((desk.db.list_games().unwrap().len(), deck.db.list_games().unwrap().len()), (1, 1));
    assert_eq!((desk.game("The Witcher 3: Wild Hunt").play_secs, deck.game("Witcher III").play_secs), (110, 110));
    assert_eq!(deck.db.list_playthroughs("b").unwrap().len(), 1);
    // Removing one still reaches the other, whatever it is called there.
    let id = deck.db.list_sessions(10, 0, None).unwrap().into_iter().find(|session| session.duration_secs == 100).unwrap().id;
    deck.db.delete_session(id).unwrap();
    for pc in [&deck, &desk, &deck] {
        pc.sync();
    }
    assert_eq!((desk.game("The Witcher 3: Wild Hunt").play_secs, deck.game("Witcher III").play_secs), (10, 10));
}

#[test]
fn a_third_pc_hears_of_the_first_through_the_second() {
    let house = House::new("third");
    let (desk, deck, sofa) = (house.pc("desk"), house.pc("deck"), house.pc("sofa"));
    desk.add("a", "Braid", |game| game["myRating"] = 7.into());
    desk.sync();
    deck.sync();
    let id = remembered(&desk.data).device.id;
    let shared = Place::Folder { path: desk.place.clone() };
    forget(&desk.data, &shared, &id).unwrap();
    sofa.sync();
    assert_eq!(sofa.game("Braid").my_rating, 7);
    assert!(forget(&desk.data, &shared, "../../x").is_err());
}

#[test]
fn what_does_not_travel_is_neither_sent_nor_lost() {
    let house = House::new("some");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    desk.add("a", "Limbo", |game| game["review"] = "Mine".into());
    desk.db.log_manual_session("a", 1_000, 100, "", "").unwrap();
    desk.sync_with(Travels { ratings: false, ..ALL }, &Extras::default());
    deck.sync();
    assert_eq!((deck.game("Limbo").play_secs, deck.game("Limbo").review.as_str()), (100, ""));
    // Turning sessions off for a while must not read as having removed them.
    desk.sync_with(Travels { sessions: false, ..ALL }, &Extras::default());
    desk.sync();
    deck.sync();
    assert_eq!((deck.game("Limbo").play_secs, deck.game("Limbo").review.as_str()), (100, "Mine"));
    // Without new games, a game only the other PC has is left there.
    let sofa = house.pc("sofa");
    sofa.sync_with(Travels { games: false, ..ALL }, &Extras::default());
    assert!(sofa.db.list_games().unwrap().is_empty());
}

#[test]
fn a_pc_that_joins_follows_the_settings_already_there() {
    let house = House::new("settings");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    let with = |theme: &str| Extras { settings: [("theme".to_string(), theme.into())].into(), ..Extras::default() };
    desk.sync_with(ALL, &with("aurora"));
    assert_eq!(deck.sync_with(ALL, &with("zinc")).extras.settings["theme"], "aurora");
    deck.sync_with(ALL, &with("aurora"));
    assert!(desk.sync_with(ALL, &with("aurora")).extras.settings.is_empty());
    deck.sync_with(ALL, &with("mars"));
    assert_eq!(desk.sync_with(ALL, &with("aurora")).extras.settings["theme"], "mars");
}

#[test]
fn a_half_copied_file_and_a_missing_folder_change_nothing() {
    let house = House::new("broken");
    let desk = house.pc("desk");
    desk.add("a", "Gris", |_| {});
    std::fs::create_dir_all(desk.place.join(FOLDER).join("pcs")).unwrap();
    std::fs::write(desk.place.join(FOLDER).join("pcs/ff.json"), b"{\"format\":1,\"dev").unwrap();
    assert_eq!(desk.sync().devices.len(), 1);
    let gone = library(&desk.data, &desk.db, Path::new("/not/there"), "", ALL, &Extras::default());
    assert!(gone.unwrap_err().contains("cannot be reached"));
}

fn saved(pc: &Pc, keep: Option<Keep>) -> Moved {
    std::thread::sleep(std::time::Duration::from_millis(3));
    let mut memory = remembered(&pc.data);
    this_device(&mut memory, &pc.data.file_name().unwrap().to_string_lossy());
    let game = SavedGame { id: "a".into(), title: "Hades".into(), publisher: None, dir: Some(pc.data.join("save").to_string_lossy().into_owned()), install_dir: None, prefix: None, steam_app_id: None };
    let moved = saves::sync(&Places { data: &pc.data, shared: &pc.place, backups: None }, &mut memory, &game, keep);
    write_json(&memory_file(&pc.data), &memory).unwrap();
    moved
}

#[test]
fn saves_follow_the_player_and_ask_when_both_moved_on() {
    let house = House::new("saves");
    let (desk, deck) = (house.pc("desk"), house.pc("deck"));
    let write = |pc: &Pc, text: &str| {
        std::fs::create_dir_all(pc.data.join("save")).unwrap();
        std::fs::write(pc.data.join("save/slot1.sav"), text).unwrap();
    };
    let read = |pc: &Pc| std::fs::read_to_string(pc.data.join("save/slot1.sav")).unwrap();
    write(&desk, "one");
    assert_eq!(saved(&desk, None), Moved::Sent);
    assert_eq!(saved(&deck, None), Moved::Taken { from: "desk".into() });
    assert_eq!(read(&deck), "one");
    assert_eq!((saved(&desk, None), saved(&deck, None)), (Moved::Same, Moved::Same));

    write(&deck, "two");
    assert_eq!((saved(&deck, None), saved(&desk, None)), (Moved::Sent, Moved::Taken { from: "deck".into() }));
    assert_eq!(read(&desk), "two");

    write(&desk, "from the desk");
    write(&deck, "from the deck");
    saved(&desk, None);
    assert!(matches!(saved(&deck, None), Moved::Both { .. }));
    assert_eq!(read(&deck), "from the deck");
    assert_eq!(saved(&deck, Some(Keep::Here)), Moved::Sent);
    assert_eq!(saved(&desk, None), Moved::Taken { from: "deck".into() });
    assert_eq!(read(&desk), "from the deck");
    // What gave way is among the backups.
    let kept = crate::saves::list(&deck.data, "a", "Hades", None, None);
    assert!(kept.iter().any(|copy| std::fs::read_to_string(Path::new(&copy.path).join("slot1.sav")).unwrap() == "from the desk"), "{kept:?}");
}
