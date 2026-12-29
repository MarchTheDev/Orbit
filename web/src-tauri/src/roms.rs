//! ROMs: finding the files, finding the emulators, and putting the two together.
//!
//! What a file is, which system it is for and what its title is are decided in
//! the front end, next to the list of systems. This side reads folders and
//! starts programs. Nothing here runs unless the player asked for it.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::launch_target::LaunchTarget;
use crate::store::Store;

/// Folders deeper than this are not a ROM collection any more.
const DEEPEST: usize = 8;
/// Far more than anybody plays, and enough to stop at if a drive is picked.
const MOST: usize = 50_000;

/// The program a system's games open with.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Emulator {
    pub program: PathBuf,
    /// `{rom}` is the file, `{folder}` the folder it is in and `{name}` its
    /// name without the ending. A line with none of them gets the file last.
    #[serde(default)]
    pub args: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Found {
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Scan {
    pub files: Vec<Found>,
    /// Folders that could not be read, such as ones on a drive that is unplugged.
    pub missing: Vec<String>,
}

/// Every file with one of these endings, below these folders.
pub fn scan(folders: &[String], extensions: &[String]) -> Scan {
    let mut result = Scan::default();
    for folder in folders {
        if std::fs::read_dir(folder).is_err() {
            result.missing.push(folder.clone());
            continue;
        }
        let mut waiting = vec![(PathBuf::from(folder), 0)];
        while let Some((dir, depth)) = waiting.pop() {
            let Ok(entries) = std::fs::read_dir(dir) else { continue };
            for entry in entries.flatten() {
                let (path, Ok(kind)) = (entry.path(), entry.file_type()) else { continue };
                if kind.is_dir() && depth < DEEPEST {
                    waiting.push((path, depth + 1));
                } else if kind.is_file() && has_ending(&path, extensions) {
                    if result.files.len() >= MOST {
                        return result;
                    }
                    let bytes = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
                    result.files.push(Found { path: path.to_string_lossy().into_owned(), bytes });
                }
            }
        }
    }
    result.files.sort_by(|a, b| a.path.cmp(&b.path));
    result.files.dedup_by(|a, b| a.path == b.path);
    result
}

fn has_ending(path: &Path, extensions: &[String]) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| extensions.iter().any(|wanted| wanted.eq_ignore_ascii_case(ext)))
}

/// Emulators on this machine, by the name that was asked for, and the cores
/// RetroArch has.
#[derive(Debug, Default, Serialize)]
pub struct Installed {
    pub programs: HashMap<String, String>,
    pub cores: Vec<String>,
}

/// Look where emulators are usually put, a couple of folders deep.
///
/// A name ending in `*` matches any program that starts with it, for the
/// emulators that write their version or build into the file name.
pub fn installed(names: &[String]) -> Installed {
    let mut found = Installed::default();
    for (place, depth) in usual_places() {
        look_in(&place, depth, names, &mut found.programs);
    }
    let mut folders = core_folders();
    if let Some(folder) = found.programs.iter().find(|(name, _)| name.starts_with("retroarch")).and_then(|(_, path)| Path::new(path).parent()) {
        folders.push(folder.join("cores"));
    }
    for folder in folders {
        let Ok(entries) = std::fs::read_dir(folder) else { continue };
        for path in entries.flatten().map(|entry| entry.path()) {
            let is_core = path.file_stem().and_then(|stem| stem.to_str()).is_some_and(|stem| stem.ends_with("_libretro"));
            let library = path.extension().is_some_and(|ext| ext == "so" || ext == "dll");
            if is_core && library {
                found.cores.push(path.to_string_lossy().into_owned());
            }
        }
    }
    found.cores.sort();
    found.cores.dedup();
    found
}

fn look_in(place: &Path, depth: usize, names: &[String], found: &mut HashMap<String, String>) {
    let Ok(entries) = std::fs::read_dir(place) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if depth > 0 {
                look_in(&path, depth - 1, names, found);
            }
            continue;
        }
        let Some(file) = path.file_name().and_then(|name| name.to_str()).map(str::to_lowercase) else { continue };
        for name in names.iter().filter(|name| matches(name, &file)) {
            found.entry(name.clone()).or_insert_with(|| path.to_string_lossy().into_owned());
        }
    }
}

/// `file` is already lowercase. Only programs count, so a manual is not one.
fn matches(name: &str, file: &str) -> bool {
    let name = name.to_lowercase();
    match name.strip_suffix('*') {
        Some(start) => file.starts_with(start) && (file.ends_with(".exe") || file.ends_with(".appimage")),
        None => file == name,
    }
}

#[cfg(windows)]
fn usual_places() -> Vec<(PathBuf, usize)> {
    let named = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let mut places: Vec<(PathBuf, usize)> = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA", "APPDATA"]
        .into_iter()
        .filter_map(named)
        .map(|place| (place, 1))
        .collect();
    if let Some(local) = named("LOCALAPPDATA") {
        places.push((local.join("Programs"), 2));
    }
    for drive in crate::storage::list_drives() {
        let root = PathBuf::from(drive.root);
        places.push((root.clone(), 1));
        for name in ["Emulators", "Emulation", "Emulator", "Games"] {
            places.push((root.join(name), 2));
        }
    }
    places
}

#[cfg(not(windows))]
fn usual_places() -> Vec<(PathBuf, usize)> {
    let mut places: Vec<(PathBuf, usize)> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).map(|dir| (dir, 0)).collect())
        .unwrap_or_default();
    places.push(("/var/lib/flatpak/exports/bin".into(), 0));
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        places.push((home.join(".local/share/flatpak/exports/bin"), 0));
        places.push((home.join("Applications"), 1));
        places.push((home.join("Emulation"), 2));
    }
    places
}

#[cfg(windows)]
fn core_folders() -> Vec<PathBuf> {
    std::env::var_os("APPDATA").map(|dir| vec![PathBuf::from(dir).join("RetroArch").join("cores")]).unwrap_or_default()
}

#[cfg(not(windows))]
fn core_folders() -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = ["/usr/lib/libretro", "/usr/lib64/libretro", "/usr/lib/x86_64-linux-gnu/libretro"].into_iter().map(PathBuf::from).collect();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        folders.push(home.join(".config/retroarch/cores"));
        folders.push(home.join(".var/app/org.libretro.RetroArch/config/retroarch/cores"));
    }
    folders
}

/// Give a ROM the emulator its system uses now. Any other target is untouched.
///
/// The game only remembers its system, so choosing another emulator later
/// changes every game of that system at once.
pub fn with_emulator(target: LaunchTarget, store: &Store) -> LaunchTarget {
    let LaunchTarget::Rom { system, path, .. } = target else { return target };
    let emulator = store
        .load_roms()
        .and_then(|roms| roms.get("emulators")?.get(&system).cloned())
        .and_then(|value| serde_json::from_value(value).ok());
    LaunchTarget::Rom { system, path, emulator }
}

/// The arguments for one ROM. The names are filled in after the line is split,
/// so a path with spaces or quotes in it stays one argument.
pub fn arguments(line: &str, rom: &Path) -> Vec<String> {
    let text = |value: Option<&std::ffi::OsStr>| value.map(|part| part.to_string_lossy().into_owned()).unwrap_or_default();
    let file = rom.to_string_lossy().into_owned();
    let folder = text(rom.parent().map(Path::as_os_str));
    let name = text(rom.file_stem());
    let mut args = crate::launch::parse_args(line);
    let named = ["{rom}", "{folder}", "{name}"].iter().any(|word| line.contains(word));
    if !named {
        args.push("{rom}".into());
    }
    args.iter()
        .map(|arg| match arg.as_str() {
            "{rom}" => file.clone(),
            "{folder}" => folder.clone(),
            "{name}" => name.clone(),
            other => other.replace("{rom}", &file).replace("{folder}", &folder),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("orbit-roms-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("GBA/more")).unwrap();
        dir
    }

    #[test]
    fn a_scan_reads_below_the_folder_and_reports_one_that_is_gone() {
        let dir = temp("scan");
        for name in ["GBA/a.gba", "GBA/more/b.GBA", "GBA/notes.txt"] {
            std::fs::write(dir.join(name), b"1234").unwrap();
        }
        let folder = dir.to_string_lossy().into_owned();
        // Listed twice, found once.
        let scan = scan(&[folder.clone(), folder, "/not/there".into()], &["gba".into()]);
        assert_eq!(scan.files.len(), 2);
        assert_eq!(scan.files[0].bytes, 4);
        assert_eq!(scan.missing, vec!["/not/there".to_string()]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_rom_is_always_one_argument() {
        let rom = Path::new("/roms/My Games/It's \"Me\" (USA).gba");
        assert_eq!(arguments("-b -e \"{rom}\"", rom), vec!["-b", "-e", &rom.to_string_lossy()]);
        assert_eq!(arguments("-f", rom), vec!["-f", &rom.to_string_lossy()]);
        assert_eq!(arguments("-rompath \"{folder}\" {name}", Path::new("/roms/arcade/sf2.zip")), vec!["-rompath", "/roms/arcade", "sf2"]);
    }

    #[test]
    fn emulators_are_matched_by_name_or_by_how_it_starts() {
        assert!(matches("mGBA.exe", "mgba.exe"));
        assert!(matches("duckstation*", "duckstation-qt-x64-releaseltcg.exe"));
        assert!(!matches("duckstation*", "duckstation-readme.txt"));
        assert!(!matches("mame", "mame.ini"));
    }

    #[test]
    fn a_rom_uses_the_emulator_its_system_has_now() {
        let dir = temp("resolve");
        let store = Store::new(dir.clone());
        let rom = || LaunchTarget::parse(Some(r#"{"kind":"rom","system":"gba","path":"/r/a.gba"}"#));
        assert!(matches!(with_emulator(rom(), &store), LaunchTarget::Rom { emulator: None, .. }));
        store.save_roms(&serde_json::json!({ "emulators": { "gba": { "program": "/usr/bin/mgba", "args": "" } } })).unwrap();
        let LaunchTarget::Rom { emulator: Some(emulator), .. } = with_emulator(rom(), &store) else { panic!("no emulator") };
        assert_eq!(emulator.program, PathBuf::from("/usr/bin/mgba"));
        // It is looked up each time, so it is never written down with the game.
        assert_eq!(rom().to_json(), r#"{"kind":"rom","system":"gba","path":"/r/a.gba"}"#);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
