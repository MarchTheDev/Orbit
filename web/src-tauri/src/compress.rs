//! Making a game take less room without changing how it plays.
//!
//! Windows can keep a program's files packed and unpack them as they are read.
//! Its own `compact` tool does the packing, the same way Windows packs itself
//! on a small disk, so a packed game needs nothing from Orbit to run and is
//! undone by the same tool. An update that rewrites a file leaves that file at
//! its full size, which is harmless.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;

/// A file smaller than one disk cluster cannot take less than one.
const SMALLEST: u64 = 4096;
/// Files already packed by their own format. Packing them twice gains nothing.
const PACKED: &[&str] = &[
    "7z", "avi", "bik", "bk2", "br", "cab", "flac", "gz", "jpg", "jpeg", "lz4", "m4a", "mkv", "mp3", "mp4", "ogg", "ogv", "opus", "png", "rar", "usm", "webm", "webp", "wem", "wmv", "xz", "zip", "zst",
];
/// One run of the tool: few enough files that its command line fits, and few
/// enough bytes that the progress moves and Stop is quick.
const RUN_FILES: usize = 40;
const RUN_BYTES: u64 = 256 * 1024 * 1024;
const RUN_CHARS: usize = 20_000;

static STOP: AtomicBool = AtomicBool::new(false);

/// What a finished run leaves behind.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Packed {
    /// What the files hold.
    pub full_bytes: u64,
    /// What they take on the disk now.
    pub disk_bytes: u64,
    /// The game streams straight from the disk, which packing can slow down.
    pub streams: bool,
    pub stopped: bool,
}

#[derive(Debug)]
struct File {
    path: PathBuf,
    bytes: u64,
}

pub fn stop() {
    STOP.store(true, Ordering::Relaxed);
}

/// Refuse a folder that is more than one game: a whole drive, or Windows.
fn check_folder(dir: &Path) -> Result<PathBuf, String> {
    let dir = dir.canonicalize().map_err(|_| "The game's folder is not there. Is its drive plugged in?".to_string())?;
    let windows = std::env::var_os("SystemRoot").and_then(|root| Path::new(&root).canonicalize().ok());
    let too_wide = dir.parent().is_none() || windows.is_some_and(|root| dir.starts_with(&root) || root.starts_with(&dir));
    if too_wide || !dir.is_dir() {
        return Err("That folder holds more than the game, so Orbit left it alone.".into());
    }
    Ok(dir)
}

/// Every file in the game, without following links out of it.
fn files_in(dir: &Path) -> Vec<File> {
    let mut found = Vec::new();
    let mut waiting = vec![dir.to_path_buf()];
    while let Some(folder) = waiting.pop() {
        let Ok(entries) = std::fs::read_dir(folder) else { continue };
        for entry in entries.flatten() {
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                waiting.push(entry.path());
            } else if kind.is_file() {
                if let Ok(meta) = entry.metadata() {
                    found.push(File { path: entry.path(), bytes: meta.len() });
                }
            }
        }
    }
    found
}

fn worth_packing(file: &File) -> bool {
    let packed = file
        .path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| PACKED.contains(&ext.to_ascii_lowercase().as_str()));
    file.bytes > SMALLEST && !packed
}

/// DirectStorage reads around the part of Windows that unpacks.
fn streams(files: &[File]) -> bool {
    files.iter().any(|file| file.path.file_name().is_some_and(|name| name.eq_ignore_ascii_case("dstorage.dll")))
}

/// Split the work into runs of the tool.
fn runs(files: Vec<File>) -> Vec<Vec<File>> {
    let mut all: Vec<Vec<File>> = Vec::new();
    let (mut bytes, mut chars) = (0, 0);
    for file in files {
        let length = file.path.as_os_str().len() + 3;
        let full = all.last().is_none_or(|run| run.len() >= RUN_FILES || bytes + file.bytes > RUN_BYTES || chars + length > RUN_CHARS);
        if full {
            all.push(Vec::new());
            (bytes, chars) = (0, 0);
        }
        bytes += file.bytes;
        chars += length;
        if let Some(run) = all.last_mut() {
            run.push(file);
        }
    }
    all
}

/// What a file takes on the disk, which for a packed one is less than it holds.
#[cfg(windows)]
fn disk_bytes(file: &File) -> u64 {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{GetLastError, NO_ERROR};
    use windows::Win32::Storage::FileSystem::{GetCompressedFileSizeW, INVALID_FILE_SIZE};

    let wide: Vec<u16> = file.path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut high = 0u32;
    // SAFETY: `wide` ends in a zero and outlives the call, and `high` is ours.
    let low = unsafe { GetCompressedFileSizeW(PCWSTR(wide.as_ptr()), Some(&mut high)) };
    if low == INVALID_FILE_SIZE && unsafe { GetLastError() } != NO_ERROR {
        return file.bytes;
    }
    (u64::from(high) << 32) | u64::from(low)
}

#[cfg(not(windows))]
fn disk_bytes(file: &File) -> u64 {
    file.bytes
}

/// The path as the tool wants it: `canonicalize` adds a prefix it does not know.
fn plain(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\UNC\") {
        Some(share) => PathBuf::from(format!(r"\\{share}")),
        None => PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(&text)),
    }
}

fn arguments(undo: bool, smallest: bool) -> [&'static str; 5] {
    let method = if smallest { "/exe:lzx" } else { "/exe:xpress16k" };
    // `/i` carries on past a file it may not touch, `/a` includes hidden ones.
    [if undo { "/u" } else { "/c" }, "/a", "/i", "/q", method]
}

/// Pack or unpack every file of a game. `progress` is told bytes done and total.
pub fn run(dir: &Path, undo: bool, smallest: bool, progress: &mut dyn FnMut(u64, u64)) -> Result<Packed, String> {
    if !cfg!(windows) {
        return Err("Only Windows can compress a game in place.".into());
    }
    let dir = check_folder(dir)?;
    let files = files_in(&dir);
    if undo {
        let full: u64 = files.iter().map(|file| file.bytes).sum();
        let now: u64 = files.iter().map(disk_bytes).sum();
        let needed = full.saturating_sub(now);
        if crate::storage::disk_space(&dir).is_some_and(|(_, free)| free < needed) {
            return Err(format!("Full size needs {} more, and the drive does not have that much free.", crate::format::bytes(needed)));
        }
    }

    STOP.store(false, Ordering::Relaxed);
    let work: Vec<File> = files.into_iter().filter(|file| undo || worth_packing(file)).collect();
    let total: u64 = work.iter().map(|file| file.bytes).sum();
    let mut done = 0;
    let mut stopped = false;
    progress(0, total);
    for run in runs(work) {
        if STOP.load(Ordering::Relaxed) {
            stopped = true;
            break;
        }
        // A file it could not change stays as it was, and the sizes measured
        // at the end say what really happened, so its answer is not needed.
        crate::process::command("compact")
            .args(arguments(undo, smallest))
            .args(run.iter().map(|file| plain(&file.path)))
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map_err(|e| format!("Windows could not start its compression tool: {e}"))?;
        done += run.iter().map(|file| file.bytes).sum::<u64>();
        progress(done, total);
    }

    let files = files_in(&dir);
    Ok(Packed {
        full_bytes: files.iter().map(|file| file.bytes).sum(),
        disk_bytes: files.iter().map(disk_bytes).sum(),
        streams: streams(&files),
        stopped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(name: &str, bytes: u64) -> File {
        File { path: PathBuf::from(name), bytes }
    }

    #[test]
    fn small_and_already_packed_files_are_left_alone() {
        assert!(worth_packing(&file("data.pak", 5_000)));
        assert!(!worth_packing(&file("readme.txt", 100)));
        assert!(!worth_packing(&file("intro.BIK", 5_000_000)));
    }

    #[test]
    fn work_is_split_by_count_and_by_size_and_nothing_is_lost() {
        let many = runs((0..100).map(|i| file(&format!("f{i}"), 10)).collect());
        assert_eq!(many.iter().map(Vec::len).collect::<Vec<_>>(), vec![40, 40, 20]);
        let big = runs(vec![file("a", RUN_BYTES * 4), file("b", 10), file("c", 10)]);
        assert_eq!(big.iter().map(Vec::len).collect::<Vec<_>>(), vec![1, 2]);
        assert!(runs(Vec::new()).is_empty());
    }

    #[test]
    fn a_whole_drive_is_refused() {
        assert!(check_folder(Path::new("/")).is_err());
        assert!(check_folder(Path::new("/not/there")).is_err());
    }

    #[test]
    fn a_game_that_streams_from_the_disk_is_noticed() {
        assert!(streams(&[file("bin/DStorage.dll", 1)]));
        assert!(!streams(&[file("bin/game.dll", 1)]));
    }

    #[test]
    fn the_tool_gets_ordinary_paths() {
        assert_eq!(plain(Path::new(r"\\?\C:\Games\a.pak")), PathBuf::from(r"C:\Games\a.pak"));
        assert_eq!(plain(Path::new(r"\\?\UNC\nas\g\a.pak")), PathBuf::from(r"\\nas\g\a.pak"));
        assert_eq!(arguments(true, true)[0], "/u");
    }
}
