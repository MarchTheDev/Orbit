//! Send the copies Orbit already made to a cloud, through rclone.
//!
//! The copy that stays on this machine does not need rclone, and nothing is
//! installed on the system to make it. rclone lives in Orbit's own folder,
//! talks to a remote named `orbit`, and only moves the backup tree that is
//! already there. A remote the player set up themselves is used as it is, and
//! is never deleted from their rclone.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::process;
use crate::saves;

const FETCH_CAP: u64 = 80 * 1024 * 1024;
const AUTH_WAIT: Duration = Duration::from_secs(300);
/// Returned to the window when the browser tab is closed or Cancel is pressed.
/// It is not a sentence for the player: the box just stops waiting.
const SIGN_IN_CLOSED: &str = "sign-in-closed";

struct SignInWatch {
    browser: Option<std::process::Child>,
    profile: PathBuf,
    tracked: bool,
    seen: bool,
    /// A tab was handed to the normal browser. A retry must not open another.
    page: bool,
    started: Instant,
    rclone: Option<u32>,
}

static SIGN_IN_CANCEL: AtomicBool = AtomicBool::new(false);
static SIGN_IN: Mutex<Option<SignInWatch>> = Mutex::new(None);

/// What the corner ring shows while rclone is copying.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudPulse {
    pub up: bool,
    pub heading: String,
    pub title: String,
    pub percent: Option<u8>,
    pub detail: String,
}

type PulseSink = Arc<dyn Fn(CloudPulse) + Send + Sync>;
static PULSE: Mutex<Option<PulseSink>> = Mutex::new(None);
static PULSE_UP: AtomicBool = AtomicBool::new(true);
static PULSE_HEADING: Mutex<String> = Mutex::new(String::new());
static PULSE_TITLE: Mutex<String> = Mutex::new(String::new());

/// Start reporting a copy. A later copy replaces this; the last one to finish clears it.
pub fn begin_pulse(up: bool, heading: &str, sink: PulseSink) {
    PULSE_UP.store(up, Ordering::SeqCst);
    if let Ok(mut slot) = PULSE_HEADING.lock() {
        *slot = heading.to_string();
    }
    if let Ok(mut slot) = PULSE_TITLE.lock() {
        slot.clear();
    }
    if let Ok(mut slot) = PULSE.lock() {
        *slot = Some(sink);
    }
    tell_pulse(None, "Starting…");
}

pub fn end_pulse() {
    if let Ok(mut slot) = PULSE.lock() {
        *slot = None;
    }
}

/// The game whose files are being copied now, so the ring is not an unnamed spinner.
pub fn note_game(title: &str) {
    if let Ok(mut slot) = PULSE_TITLE.lock() {
        *slot = title.to_string();
    }
    tell_pulse(None, "Copying…");
}

pub fn note_wait(detail: &str) {
    tell_pulse(None, detail);
}

fn tell_pulse(percent: Option<u8>, detail: &str) {
    let sink = PULSE.lock().ok().and_then(|slot| slot.clone());
    let Some(sink) = sink else {
        return;
    };
    let heading = PULSE_HEADING
        .lock()
        .ok()
        .map(|slot| slot.clone())
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| {
            if PULSE_UP.load(Ordering::SeqCst) {
                "Sending to the cloud".into()
            } else {
                "Restoring from the cloud".into()
            }
        });
    let title = PULSE_TITLE.lock().ok().map(|slot| slot.clone()).unwrap_or_default();
    sink(CloudPulse {
        up: PULSE_UP.load(Ordering::SeqCst),
        heading,
        title,
        percent,
        detail: detail.to_string(),
    });
}

fn note_stats_line(line: &str) {
    let Some(percent) = transfer_percent(line) else {
        return;
    };
    tell_pulse(Some(percent), &short_stats(line));
}

fn transfer_percent(line: &str) -> Option<u8> {
    let lower = line.to_ascii_lowercase();
    if !(lower.contains("transferred") || lower.contains("eta")) {
        return None;
    }
    let idx = line.rfind('%')?;
    let bytes = line.as_bytes();
    let mut start = idx;
    while start > 0 && bytes[start - 1].is_ascii_digit() {
        start -= 1;
    }
    if start == idx {
        return None;
    }
    let n: u8 = line[start..idx].parse().ok()?;
    if n > 100 { None } else { Some(n) }
}

fn short_stats(line: &str) -> String {
    let text = line.trim();
    let text = text.rsplit("NOTICE:").next().unwrap_or(text).trim();
    let text = text.strip_prefix("Transferred:").unwrap_or(text).trim();
    let text: String = text.chars().take(72).collect();
    if text.is_empty() { "Copying…".into() } else { text }
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudStatus {
    pub ready: bool,
    pub version: String,
    /// True when the copy in Orbit's folder is the one that will run, rather
    /// than rclone that was already on this PC.
    pub placed: bool,
    /// The folder Orbit keeps its own rclone in. Empty until that folder is known.
    pub folder: String,
    /// True only when Orbit's own copy is older than the current release.
    pub update: bool,
    /// The current release, when it was looked up. Empty if that check did not answer.
    pub latest: String,
}

/// One game whose copies should be sent, rather than the whole tree.
#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudGame {
    pub id: String,
    pub title: String,
    pub publisher: Option<String>,
    /// The game's own save folder. A cloud copy can be made from this even
    /// when nothing has been backed up on this PC yet.
    #[serde(default)]
    pub dir: Option<String>,
}

pub async fn status(data_dir: &Path) -> CloudStatus {
    let folder = data_dir.join("tools");
    let own = folder.join(binary_name());
    let folder = folder.display().to_string();
    let mut found = if own.is_file() {
        CloudStatus {
            ready: true,
            version: version_of(&own).unwrap_or_default(),
            placed: true,
            folder,
            update: false,
            latest: String::new(),
        }
    } else {
        match which(binary_name()) {
            Some(path) => CloudStatus {
                ready: true,
                version: version_of(&path).unwrap_or_default(),
                placed: false,
                folder,
                update: false,
                latest: String::new(),
            },
            None => CloudStatus {
                ready: false,
                version: String::new(),
                placed: false,
                folder,
                update: false,
                latest: String::new(),
            },
        }
    };
    // Only Orbit's own copy can be replaced. A rclone already on this PC is left alone,
    // and the button stays hidden unless the current release is actually newer.
    if found.placed {
        if let Some(latest) = latest_release().await {
            found.update = version_newer(&latest, &found.version);
            found.latest = latest;
        }
    }
    found
}

/// Download the official rclone build into Orbit's folder. Not a system install.
///
/// `replace` fetches a new copy even when Orbit already has one, which is how
/// an update works. A rclone that was already on this PC is left where it is.
pub async fn fetch(data_dir: &Path, replace: bool) -> Result<String, String> {
    let dest = data_dir.join("tools").join(binary_name());
    if dest.is_file() && !replace {
        return Ok(format!(
            "rclone is ready ({})",
            version_of(&dest).unwrap_or_else(|| "installed".into())
        ));
    }
    let name = archive_name()?;
    let url = format!("https://downloads.rclone.org/{name}");
    let tools = data_dir.join("tools");
    fs::create_dir_all(&tools).map_err(|e| format!("Could not create Orbit's tools folder: {e}"))?;
    let archive = tools.join(name);
    download(&url, &archive).await?;
    let unpacked = tools.join("rclone-unpacked");
    let _ = fs::remove_dir_all(&unpacked);
    if let Err(reason) = unpack(&archive, &unpacked) {
        let _ = fs::remove_file(&archive);
        return Err(reason);
    }
    let found = find_binary(&unpacked).ok_or_else(|| "The rclone download did not contain rclone.".to_string())?;
    let dest = tools.join(binary_name());
    let _ = fs::remove_file(&dest);
    fs::rename(&found, &dest)
        .or_else(|_| fs::copy(&found, &dest).map(|_| ()))
        .map_err(|e| format!("Could not keep rclone: {e}"))?;
    set_mode(&dest, 0o755);
    let _ = fs::remove_dir_all(&unpacked);
    let _ = fs::remove_file(&archive);
    Ok(format!(
        "rclone is ready ({})",
        version_of(&dest).unwrap_or_else(|| "downloaded".into())
    ))
}

/// Sign in to a cloud, or save a server, as `remote_name` in Orbit's config.
///
/// A failed check removes that remote again. It does not touch a remote the
/// player already had in rclone. `orbit-next` is a second sign-in used only to
/// copy the backups across, and it does not replace `orbit`.
pub fn connect(
    data_dir: &Path,
    provider: &str,
    host: &str,
    user: &str,
    password: &str,
    url: &str,
    remote_name: &str,
    folder: &str,
    code: &str,
    mailbox: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let config = config_path(data_dir)?;
    let provider = provider.trim();
    let remote_name = orbit_name(remote_name)?;
    let folder = clean_folder(folder)?;
    if matches!(provider, "drive" | "dropbox" | "onedrive" | "box") {
        prepare_oauth_port(&config, tell)?;
    }
    let label = match provider {
        "drive" | "dropbox" | "box" => oauth(&bin, &config, provider, remote_name, user, password, open, tell)?,
        "onedrive" => oauth_onedrive(&bin, &config, remote_name, open, tell)?,
        "mega" | "protondrive" => account_login(&bin, &config, provider, remote_name, user, password, code, mailbox)?,
        "webdav" | "ftp" | "sftp" | "smb" => server(&bin, &config, provider, remote_name, host, user, password, url)?,
        other => return Err(format!("Orbit does not know how to connect {other}.")),
    };
    // The browser login is done. Say so before the folder is created, which
    // is the slow part, so the cloud can appear while that finishes.
    tell("signed-in");
    set_mode(&config, 0o600);
    if let Err(reason) = mkdir(&bin, Some(&config), remote_name, &folder) {
        let _ = delete_named(&bin, &config, remote_name);
        return Err(reason);
    }
    Ok(label)
}

/// Remotes rclone already has, from its own config, not Orbit's.
pub fn remotes(data_dir: &Path) -> Result<Vec<String>, String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let output = rclone(&bin, None)
        .arg("listremotes")
        .output()
        .map_err(|e| format!("Could not ask rclone what is connected: {e}"))?;
    if !output.status.success() {
        return Err(public_error(&output.stderr, "rclone could not read its own remotes."));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(|line| line.trim().trim_end_matches(':').to_string())
        .filter(|line| !line.is_empty())
        .collect())
}

/// Check a remote the player already has. Their remote is not deleted if the
/// check fails, and Orbit's config is not used.
pub fn attach(data_dir: &Path, remote: &str, folder: &str) -> Result<(), String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let remote = checked_remote(remote)?;
    let folder = clean_folder(folder)?;
    mkdir(&bin, None, remote, &folder)
}

/// Forget one Orbit remote. A name that is not Orbit's is left alone.
pub fn forget_one(data_dir: &Path, remote: &str) -> Result<(), String> {
    let remote = orbit_name(remote)?;
    let Some(bin) = binary(data_dir) else {
        return Ok(());
    };
    let config = config_path(data_dir)?;
    if !config.is_file() {
        return Ok(());
    }
    delete_named(&bin, &config, remote)
}

/// Forget Orbit's remote. A remote rclone already had is left alone: this only
/// deletes `orbit` and a waiting `orbit-next` from Orbit's own config.
pub fn forget(data_dir: &Path) -> Result<(), String> {
    let Some(bin) = binary(data_dir) else {
        return Ok(());
    };
    let config = config_path(data_dir)?;
    if !config.is_file() {
        return Ok(());
    }
    delete_named(&bin, &config, "orbit")?;
    let _ = delete_named(&bin, &config, "orbit-next");
    Ok(())
}

pub fn copy(
    data_dir: &Path,
    backup_root: Option<&str>,
    remote: &str,
    own: bool,
    up: bool,
    folder: Option<&str>,
    only: Option<&[CloudGame]>,
) -> Result<String, String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let remote = checked_remote(remote)?;
    let folder = clean_folder(folder.unwrap_or("Orbit"))?;
    let source = saves::root_of(data_dir, backup_root);
    if !up {
        fs::create_dir_all(&source).map_err(|e| format!("Could not create the copies folder: {e}"))?;
    }
    let config = config_for(data_dir, own)?;
    if !up {
        let games = only.ok_or_else(|| "Choose a game to restore.".to_string())?;
        return restore_games(&bin, config.as_deref(), data_dir, backup_root, remote, &folder, games);
    }
    if let Some(games) = only {
        return copy_games(&bin, config.as_deref(), data_dir, backup_root, remote, &folder, games);
    }
    if !source.is_dir() {
        return Err("There are no copies to send yet. Back up a game first.".into());
    }
    let cloud = format!("{remote}:{folder}");
    run_copy(&bin, config.as_deref(), &source.to_string_lossy(), &cloud)?;
    Ok(format!("Sent the copies to {remote}."))
}

/// Make `to` the same as `from`, one of which is on a cloud and written as its
/// path there. Answers false when that path does not exist yet.
pub fn mirror(data_dir: &Path, remote: &str, own: bool, path: &str, local: &Path, up: bool) -> Result<bool, String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let config = config_for(data_dir, own)?;
    let cloud = format!("{}:{}", checked_remote(remote)?, clean_folder(path)?);
    let local = local.to_string_lossy();
    let (from, to) = if up { (local.as_ref(), cloud.as_str()) } else { (cloud.as_str(), local.as_ref()) };
    let command = if Path::new(local.as_ref()).is_file() { "copyto" } else { "sync" };
    let output = rclone_transfer(&bin, config.as_deref(), command, from, to, false)?;
    if output.status.success() {
        return Ok(true);
    }
    if !up && is_missing_remote(&output.stdout, &output.stderr) {
        return Ok(false);
    }
    Err(copy_error(&output.stdout, &output.stderr))
}

/// Remove one file from a cloud. One that is gone already is fine.
pub fn remove_file(data_dir: &Path, remote: &str, own: bool, path: &str) -> Result<(), String> {
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let config = config_for(data_dir, own)?;
    let output = rclone(&bin, config.as_deref())
        .arg("deletefile")
        .arg(format!("{}:{}", checked_remote(remote)?, clean_folder(path)?))
        .output()
        .map_err(|e| format!("Could not start rclone: {e}"))?;
    if output.status.success() || is_missing_remote(&output.stdout, &output.stderr) {
        return Ok(());
    }
    Err(public_error(&output.stderr, "The file could not be removed."))
}

/// Move the copies from one path to another on the same cloud.
///
/// An empty source is not an error: the next backup uses the new path.
pub fn move_folder(data_dir: &Path, remote: &str, own: bool, from: &str, to: &str) -> Result<String, String> {
    let remote = checked_remote(remote)?;
    let from = clean_folder(from)?;
    let to = clean_folder(to)?;
    if from == to {
        return Ok("The copies are already there.".into());
    }
    if to.starts_with(&format!("{from}/")) || from.starts_with(&format!("{to}/")) {
        return Err("Choose a path that is not inside the current one.".into());
    }
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let config = config_for(data_dir, own)?;
    let output = rclone(&bin, config.as_deref())
        .args(["moveto"])
        .arg(format!("{remote}:{from}"))
        .arg(format!("{remote}:{to}"))
        .output()
        .map_err(|e| format!("Could not start rclone: {e}"))?;
    if output.status.success() {
        return Ok(format!("Moved the copies to {to}."));
    }
    let detail = String::from_utf8_lossy(&output.stderr).to_lowercase();
    if detail.contains("not found")
        || detail.contains("doesn't exist")
        || detail.contains("does not exist")
        || detail.contains("directory not found")
    {
        let _ = mkdir(&bin, config.as_deref(), remote, &to);
        return Ok(format!("The next copies will go to {to}."));
    }
    Err(public_error(&output.stderr, "The folder could not be moved."))
}

/// Copy the cloud folder from one remote onto another.
///
/// The two remotes can live in different rclone configs. A temporary config is
/// used only for that copy, then removed. Neither remote is deleted.
pub fn transfer(
    data_dir: &Path,
    from_remote: &str,
    from_own: bool,
    to_remote: &str,
    to_own: bool,
    folder: Option<&str>,
) -> Result<String, String> {
    let from_remote = checked_remote(from_remote)?.to_string();
    let to_remote = checked_remote(to_remote)?.to_string();
    if from_remote == to_remote && from_own == to_own {
        return Err("That is already this cloud.".into());
    }
    let folder = clean_folder(folder.unwrap_or("Orbit"))?;
    let bin = binary(data_dir).ok_or_else(|| "Get rclone in Settings, under Backups, first.".to_string())?;
    let from_config = config_for(data_dir, from_own)?;
    let to_config = config_for(data_dir, to_own)?;
    let mut cleanup = None;
    let (config, from_name, to_name) = if from_own == to_own {
        (from_config, from_remote.clone(), to_remote.clone())
    } else {
        let from_text = show_remote(&bin, from_config.as_deref(), &from_remote)?;
        let to_text = show_remote(&bin, to_config.as_deref(), &to_remote)?;
        let to_name = if from_remote == to_remote {
            unused_name(&from_text, &format!("{to_remote}-copy"))
        } else {
            to_remote.clone()
        };
        let to_text = if to_name == to_remote {
            to_text
        } else {
            retitle(&to_text, &to_remote, &to_name)
        };
        let path = data_dir.join("tools").join("rclone-transfer.conf");
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Could not prepare the copy: {e}"))?;
        }
        fs::write(&path, format!("{from_text}\n{to_text}\n")).map_err(|e| format!("Could not prepare the copy: {e}"))?;
        set_mode(&path, 0o600);
        cleanup = Some(path.clone());
        (Some(path), from_remote, to_name)
    };
    let result = run_copy(
        &bin,
        config.as_deref(),
        &format!("{from_name}:{folder}"),
        &format!("{to_name}:{folder}"),
    )
    .map(|_| "Copied the copies to the other cloud.".to_string());
    if let Some(path) = cleanup {
        let _ = fs::remove_file(path);
    }
    result
}

/// Make the waiting second sign-in the one Orbit uses, and drop the old one.
pub fn adopt(data_dir: &Path) -> Result<String, String> {
    let config = config_path(data_dir)?;
    if !config.is_file() {
        return Err("There is no other cloud waiting.".into());
    }
    let text = fs::read_to_string(&config).map_err(|e| format!("Could not read the cloud sign-in: {e}"))?;
    if !has_section(&text, "orbit-next") {
        return Err("There is no other cloud waiting.".into());
    }
    let text = rename_remote_text(&text, "orbit-next", "orbit");
    fs::write(&config, &text).map_err(|e| format!("Could not switch clouds: {e}"))?;
    set_mode(&config, 0o600);
    let kind = kind_in_section(&text, "orbit").unwrap_or_default();
    Ok(label_of(&kind).to_string())
}

/// Drop a second sign-in that was only used to copy across. The current one stays.
pub fn drop_next(data_dir: &Path) -> Result<(), String> {
    let Some(bin) = binary(data_dir) else {
        return Ok(());
    };
    let config = config_path(data_dir)?;
    if !config.is_file() {
        return Ok(());
    }
    delete_named(&bin, &config, "orbit-next")
}

/// The service's own web page, when it has one. A server has none.
pub fn page(data_dir: &Path, remote: &str, own: bool, provider: &str) -> Option<String> {
    let kind = kind_of_label(provider).or_else(|| remote_kind(data_dir, remote, own));
    match kind.as_deref() {
        Some("drive") => Some("https://drive.google.com/".into()),
        Some("onedrive") => Some("https://onedrive.live.com/".into()),
        Some("dropbox") => Some("https://www.dropbox.com/home".into()),
        Some("box") => Some("https://app.box.com/".into()),
        Some("mega") => Some("https://mega.nz/fm".into()),
        Some("protondrive") => Some("https://drive.proton.me/".into()),
        _ => None,
    }
}

/// A second sign-in that is waiting to be used, or nothing.
pub fn pending(data_dir: &Path) -> Option<String> {
    let config = config_path(data_dir).ok()?;
    let text = fs::read_to_string(config).ok()?;
    if !has_section(&text, "orbit-next") {
        return None;
    }
    Some(label_of(&kind_in_section(&text, "orbit-next").unwrap_or_default()).to_string())
}

fn oauth(
    bin: &Path,
    config: &Path,
    provider: &str,
    remote_name: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    let client_id = client_id.trim();
    let client_secret = client_secret.trim();
    let own_client = provider == "drive" && !client_id.is_empty() && !client_secret.is_empty();
    let token = authorize(
        bin,
        config,
        provider,
        if own_client { client_id } else { "" },
        if own_client { client_secret } else { "" },
        open,
        tell,
    )?;
    let mut fields = Vec::new();
    if own_client {
        fields.push(("client_id", client_id));
        fields.push(("client_secret", client_secret));
    }
    save_signed_in(bin, config, remote_name, provider, &token, &fields)?;
    Ok(label_of(provider).into())
}

fn oauth_onedrive(
    bin: &Path,
    config: &Path,
    remote_name: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    let token = authorize(bin, config, "onedrive", "", "", open, tell)?;
    save_signed_in(bin, config, remote_name, "onedrive", &token, &[("drive_type", "personal")])
        .map_err(|err| format!("{err} A work account can be a remote rclone already has."))?;
    Ok("OneDrive".into())
}

/// Keep the sign-in that just finished, without starting another browser login.
///
/// `config create` on its own walks the wizard. The default answer to "replace
/// this token?" is yes, and that opens the login page again while the first
/// tab's login is still being recognised. One non-interactive step writes the
/// token and stops. If that step does not leave a token, the file is written
/// here instead. Either way the browser is not opened again.
fn save_signed_in(
    bin: &Path,
    config: &Path,
    remote_name: &str,
    provider: &str,
    token: &str,
    fields: &[(&str, &str)],
) -> Result<(), String> {
    let _ = delete_named(bin, config, remote_name);
    let mut command = rclone(bin, Some(config));
    command.args(["config", "create", "--non-interactive", remote_name, provider]);
    for (key, value) in fields {
        if !value.is_empty() {
            command.args([key, value]);
        }
    }
    let output = command
        .args(["token"])
        .arg(token)
        .output()
        .map_err(|e| format!("Could not save that cloud: {e}"))?;
    if output.status.success() && remote_has_token(config, remote_name) {
        return Ok(());
    }
    write_token_remote(config, remote_name, provider, token, fields)
}

fn remote_has_token(config: &Path, name: &str) -> bool {
    let Ok(text) = fs::read_to_string(config) else {
        return false;
    };
    parse_ini(&text).1.iter().any(|section| {
        section.name == name
            && section.lines.iter().any(|line| {
                let line = line.trim();
                line.starts_with("token") && line.contains('=') && line.contains('{')
            })
    })
}

fn write_token_remote(
    config: &Path,
    name: &str,
    provider: &str,
    token: &str,
    fields: &[(&str, &str)],
) -> Result<(), String> {
    let name = orbit_name(name)?;
    let token = token.replace(['\n', '\r'], "");
    if !token.starts_with('{') || !token.ends_with('}') {
        return Err("rclone did not return a sign-in.".into());
    }
    let text = fs::read_to_string(config).unwrap_or_default();
    let (preamble, mut sections) = parse_ini(&text);
    sections.retain(|section| section.name != name);
    let mut lines = vec![format!("[{name}]"), format!("type = {provider}")];
    for (key, value) in fields {
        if value.is_empty() || value.contains('\n') || value.contains('\r') {
            continue;
        }
        lines.push(format!("{key} = {value}"));
    }
    lines.push(format!("token = {token}"));
    sections.push(IniSection { name: name.to_string(), lines });
    if let Some(parent) = config.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not save that sign-in: {e}"))?;
    }
    fs::write(config, write_ini(&preamble, &sections)).map_err(|e| format!("Could not save that sign-in: {e}"))?;
    set_mode(config, 0o600);
    Ok(())
}

fn server(
    bin: &Path,
    config: &Path,
    provider: &str,
    remote_name: &str,
    host: &str,
    user: &str,
    password: &str,
    url: &str,
) -> Result<String, String> {
    let host = host.trim();
    let url = url.trim();
    if provider == "webdav" && url.is_empty() {
        return Err("A WebDAV address is needed.".into());
    }
    if provider != "webdav" && host.is_empty() {
        return Err("A server address is needed.".into());
    }
    let obscured = if password.is_empty() {
        String::new()
    } else {
        obscure(bin, password)?
    };
    let _ = delete_named(bin, config, remote_name);
    let mut cmd = rclone(bin, Some(config));
    cmd.args(["config", "create", remote_name, provider]);
    if provider == "webdav" {
        cmd.args(["url", url, "vendor", "other"]);
    } else {
        cmd.args(["host", host]);
    }
    if !user.trim().is_empty() {
        cmd.args(["user", user.trim()]);
    }
    if !obscured.is_empty() {
        cmd.args(["pass", &obscured]);
    }
    let output = cmd.output().map_err(|e| format!("Could not save that server: {e}"))?;
    if !output.status.success() {
        return Err(public_error(&output.stderr, "rclone could not save that server."));
    }
    Ok(label_of(provider).into())
}

/// MEGA and Proton Drive sign in with the account itself, not a browser page.
fn account_login(
    bin: &Path,
    config: &Path,
    provider: &str,
    remote_name: &str,
    user: &str,
    password: &str,
    code: &str,
    mailbox: &str,
) -> Result<String, String> {
    let user = user.trim();
    let code = code.trim();
    let mailbox = mailbox.trim();
    if user.is_empty() {
        return Err("An email address is needed.".into());
    }
    if password.is_empty() {
        return Err("A password is needed.".into());
    }
    let _ = delete_named(bin, config, remote_name);
    let mut cmd = rclone(bin, Some(config));
    // A closed input must not sit on a question. `--obscure` hides the
    // password itself, so a password that looks like an already-hidden one
    // is not stored twice and then rejected.
    cmd.arg("--auto-confirm");
    cmd.args(["config", "create", remote_name, provider]);
    if provider == "protondrive" {
        cmd.args(["username", user, "password", password]);
        if !mailbox.is_empty() {
            cmd.args(["mailbox_password", mailbox]);
        }
    } else {
        cmd.args(["user", user, "pass", password]);
    }
    if !code.is_empty() {
        cmd.args(["2fa", code]);
    }
    cmd.arg("--obscure");
    let mut child = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not save that account: {e}"))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out_thread = std::thread::spawn(move || read_pipe(stdout));
    let err_thread = std::thread::spawn(move || read_pipe(stderr));
    let started = Instant::now();
    let status = loop {
        if started.elapsed() > Duration::from_secs(90) {
            let _ = child.kill();
            let _ = out_thread.join();
            let _ = err_thread.join();
            return Err("That account did not answer. Check the email, password, and code.".into());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => {
                let _ = child.kill();
                let _ = out_thread.join();
                let _ = err_thread.join();
                return Err(format!("rclone stopped while saving that account: {e}"));
            }
        }
    };
    let mut detail = err_thread.join().unwrap_or_default();
    if detail.is_empty() {
        detail = out_thread.join().unwrap_or_default();
    } else {
        let _ = out_thread.join();
    }
    if !status.success() {
        let mut shown = String::from_utf8_lossy(&detail).to_string();
        for secret in [password, mailbox, code] {
            if secret.len() >= 4 {
                shown = shown.replace(secret, "••••");
            }
        }
        return Err(public_error(shown.as_bytes(), "That account could not be saved."));
    }
    Ok(label_of(provider).into())
}

fn read_pipe(pipe: Option<impl Read>) -> Vec<u8> {
    let mut buf = Vec::new();
    if let Some(mut pipe) = pipe {
        let _ = pipe.read_to_end(&mut buf);
    }
    buf
}

/// A finished sign-in can leave 127.0.0.1:53682 busy with nobody listening.
/// That is not another sign-in. Stop an Orbit rclone that is still waiting,
/// then wait the port out instead of refusing the next cloud.
fn prepare_oauth_port(config: &Path, tell: &(dyn Fn(&str) + Send + Sync)) -> Result<(), String> {
    // The pid file is cheap. Looking through every process waits, so that
    // only happens once the port is actually busy.
    clear_stale_sign_in(config);
    let started = Instant::now();
    let mut told = false;
    let mut released = false;
    loop {
        match auth_port() {
            AuthPort::Free | AuthPort::Unknown => return Ok(()),
            AuthPort::Blocked => return Ok(()),
            AuthPort::Busy => {
                if !released {
                    release_our_authorize(config);
                    released = true;
                    continue;
                }
                if !listeners_on_auth_port() {
                    if !told {
                        tell("The last sign-in is letting go of the port. Orbit will try again in a moment.");
                        told = true;
                    }
                    if started.elapsed() > Duration::from_secs(120) {
                        return Err("The last sign-in is still letting go of the port. Wait a minute and try the cloud again.".into());
                    }
                    std::thread::sleep(Duration::from_secs(1));
                    continue;
                }
                if started.elapsed() > Duration::from_secs(4) {
                    return Err("The sign-in page is still open from the last attempt. Close that browser tab and try again.".into());
                }
                std::thread::sleep(Duration::from_millis(400));
            }
        }
    }
}

fn release_our_authorize(config: &Path) {
    clear_stale_sign_in(config);
    for pid in rclone_authorize_pids() {
        kill_pid(pid);
    }
    for pid in listening_pids() {
        if process_is_rclone(pid) {
            kill_pid(pid);
        }
    }
}

/// Processes listening on the sign-in port. Empty when the check cannot be made.
fn listening_pids() -> Vec<u32> {
    #[cfg(windows)]
    {
        let script = "Get-NetTCPConnection -LocalPort 53682 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess }";
        let Ok(output) = process::command("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
        else {
            return Vec::new();
        };
        return String::from_utf8_lossy(&output.stdout)
            .lines()
            .filter_map(|line| line.trim().parse::<u32>().ok())
            .filter(|pid| *pid > 0)
            .collect();
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

fn authorize(
    bin: &Path,
    config: &Path,
    provider: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    // Orbit's own config, so authorize does not read the rclone the player
    // already has in AppData. An empty file is enough: the token is printed,
    // then saved here afterwards.
    if !config.is_file() {
        let _ = fs::write(config, "");
    }
    clear_stale_sign_in(config);
    begin_sign_in();
    // A busy port is not another sign-in. prepare_oauth_port already waited
    // it out. Try anyway, and say so only if rclone still cannot take it.
    let result = match auth_port() {
        AuthPort::Blocked => authorize_when_port_blocked(bin, config, provider, client_id, client_secret, open, tell),
        AuthPort::Busy | AuthPort::Free | AuthPort::Unknown => {
            authorize_once(bin, config, provider, client_id, client_secret, open, tell).or_else(|err| {
                // A second authorize is a second login tab. Once the browser
                // has opened, or the player has closed it, do not start another.
                if !retry_sign_in(&err) {
                    return Err(err);
                }
                recover_authorize(bin, config, provider, client_id, client_secret, open, tell, &err)
            })
        }
    };
    finish_sign_in();
    result
}

fn retry_sign_in(err: &str) -> bool {
    if sign_in_stopped() || err == SIGN_IN_CLOSED || err.to_ascii_lowercase().contains("got code") {
        return false;
    }
    if sign_in_browser_opened() {
        return false;
    }
    sign_in_port_failed(err) || port_still_busy(err)
}

fn begin_sign_in() {
    SIGN_IN_CANCEL.store(false, Ordering::SeqCst);
    finish_sign_in();
    if let Ok(mut guard) = SIGN_IN.lock() {
        *guard = Some(SignInWatch {
            browser: None,
            profile: PathBuf::new(),
            tracked: false,
            seen: false,
            page: false,
            started: Instant::now(),
            rclone: None,
        });
    }
}

fn finish_sign_in() {
    let Some(mut sign) = SIGN_IN.lock().ok().and_then(|mut guard| guard.take()) else {
        return;
    };
    if let Some(mut child) = sign.browser.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    if !sign.profile.as_os_str().is_empty() {
        let _ = fs::remove_dir_all(&sign.profile);
    }
}

/// Stop the sign-in now. Closing the browser tab and Cancel both come here.
pub fn cancel_sign_in() {
    SIGN_IN_CANCEL.store(true, Ordering::SeqCst);
    let pid = SIGN_IN.lock().ok().and_then(|guard| guard.as_ref().and_then(|sign| sign.rclone));
    if let Some(pid) = pid {
        kill_pid(pid);
    }
    for pid in rclone_authorize_pids() {
        kill_pid(pid);
    }
    if let Ok(mut guard) = SIGN_IN.lock() {
        if let Some(sign) = guard.as_mut() {
            if let Some(child) = sign.browser.as_mut() {
                let _ = child.kill();
            }
        }
    }
}

fn remember_rclone(pid: u32) {
    if let Ok(mut guard) = SIGN_IN.lock() {
        if let Some(sign) = guard.as_mut() {
            sign.rclone = Some(pid);
        }
    }
}

fn sign_in_stopped() -> bool {
    SIGN_IN_CANCEL.load(Ordering::SeqCst)
}

fn sign_in_browser_opened() -> bool {
    SIGN_IN
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|sign| sign.page || sign.tracked))
        .unwrap_or(false)
}

/// The provider page was handed to the player's own browser, as a tab.
///
/// That tab is not a process Orbit started, so closing it cannot be seen from
/// here. Cancel still stops the wait. Remembering the handoff is what keeps a
/// later retry from opening the login a second time.
pub fn remember_sign_in_page() {
    if let Ok(mut guard) = SIGN_IN.lock() {
        if let Some(sign) = guard.as_mut() {
            sign.page = true;
        }
    }
}

/// The login window is gone, and it had actually appeared.
///
/// A launcher that exits at once is not that: the window's own process may
/// still be starting. Once the profile lock has been seen, or the grace has
/// passed with nothing running, the tab is closed.
fn sign_in_browser_closed() -> bool {
    let Ok(mut guard) = SIGN_IN.lock() else {
        return false;
    };
    let Some(sign) = guard.as_mut() else {
        return false;
    };
    if !sign.tracked {
        return false;
    }
    let running = match sign.browser.as_mut() {
        Some(child) => matches!(child.try_wait(), Ok(None)),
        None => false,
    };
    let locked = profile_in_use(&sign.profile);
    if running || locked {
        sign.seen = true;
        return false;
    }
    if !sign.seen {
        // A launcher that exits at once handed the page to a browser we are not
        // watching. Stopping here would close a sign-in that is still on screen.
        // Cancel still stops that one.
        if sign.started.elapsed() >= Duration::from_secs(2) {
            sign.tracked = false;
        }
        return false;
    }
    true
}

fn profile_in_use(dir: &Path) -> bool {
    if dir.as_os_str().is_empty() {
        return false;
    }
    ["SingletonLock", "SingletonCookie", "SingletonSocket", "lockfile", "parent.lock"]
        .iter()
        .any(|name| dir.join(name).exists())
}

/// A local `/auth` address is never opened. That redirect asks for the login again.
pub fn may_open_sign_in(url: &str) -> bool {
    let url = url.trim();
    !url.is_empty()
        && !is_local_auth(url)
        && (url.starts_with("https://") || url.starts_with("http://"))
}

fn recover_authorize(
    bin: &Path,
    config: &Path,
    provider: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
    err: &str,
) -> Result<String, String> {
    // A finished browser login must not start another one. The cloud is already
    // added when the code arrives, and a retry is the second login tab.
    if err.to_ascii_lowercase().contains("got code") {
        return Err(err.to_string());
    }
    if sign_in_port_failed(err) {
        return authorize_when_port_blocked(bin, config, provider, client_id, client_secret, open, tell);
    }
    if !port_still_busy(err) {
        return Err(err.to_string());
    }
    release_our_authorize(config);
    std::thread::sleep(Duration::from_secs(2));
    match auth_port() {
        AuthPort::Blocked => return authorize_when_port_blocked(bin, config, provider, client_id, client_secret, open, tell),
        AuthPort::Busy | AuthPort::Free | AuthPort::Unknown => {}
    }
    authorize_once(bin, config, provider, client_id, client_secret, open, tell).or_else(|again| {
        if sign_in_port_failed(&again) {
            authorize_when_port_blocked(bin, config, provider, client_id, client_secret, open, tell)
        } else if port_still_busy(&again) {
            Err("The last sign-in is still letting go of the port. Wait a minute and try the cloud again.".into())
        } else {
            Err(again)
        }
    })
}

fn port_still_busy(err: &str) -> bool {
    let lower = err.to_ascii_lowercase();
    lower.contains("address already in use")
        || lower.contains("only one usage of each socket address")
        || lower.contains("sign-in port is already in use")
}

fn authorize_once(
    bin: &Path,
    config: &Path,
    provider: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    // `--auto-confirm` answers rclone's extra questions with their defaults, so
    // a closed input does not look like the player cancelled. rclone logs the
    // redirect address (`http://127.0.0.1:53682/` or `http://localhost:53682/`)
    // before the real page. Opening that address fails the login. The local
    // `/auth` address is also not what the browser should open: it only
    // redirects, and that redirect is requested again after the login, as a
    // second tab that asks for the account once more.
    //
    // The flag has to come before the provider, or rclone opens that page
    // itself. Orbit opens the provider page once, as a tab in the normal browser.
    let mut command = rclone(bin, Some(config));
    #[cfg(unix)]
    {
        command.env("BROWSER", "true");
    }
    command
        .args(["--auto-confirm", "authorize", "--auth-no-open-browser", provider]);
    if !client_id.is_empty() && !client_secret.is_empty() {
        command.arg(client_id).arg(client_secret);
    }
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start rclone: {e}"))?;
    remember_rclone(child.id());
    let pid_file = config.parent().map(|dir| {
        let path = dir.join("sign-in.pid");
        let _ = fs::write(&path, child.id().to_string());
        path
    });
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let text = Arc::new(Mutex::new(String::new()));
    let link = Arc::new(Mutex::new(None));
    let mut readers = Vec::new();
    // stdout and stderr are different types, so each reader is started on its own.
    if let Some(stdout) = stdout {
        readers.push(read_auth(stdout, &text, &link));
    }
    if let Some(stderr) = stderr {
        readers.push(read_auth(stderr, &text, &link));
    }
    let opened = AtomicBool::new(false);
    let signed = AtomicBool::new(false);
    let started = Instant::now();
    let status = loop {
        // A window closed after the code arrived is the success page going
        // away, not an abandoned login. Killing rclone there drops the token.
        if sign_in_stopped() || (sign_in_browser_closed() && !signed.load(Ordering::SeqCst)) {
            let _ = child.kill();
            for reader in readers {
                let _ = reader.join();
            }
            if let Some(path) = &pid_file {
                let _ = fs::remove_file(path);
            }
            tell("closed");
            return Err(SIGN_IN_CLOSED.into());
        }
        if let Some(url) = link.lock().unwrap_or_else(|e| e.into_inner()).clone() {
            if !opened.load(Ordering::SeqCst) {
                let so_far = text.lock().unwrap_or_else(|e| e.into_inner()).clone();
                if so_far.to_ascii_lowercase().contains("got code") {
                    // The first tab already finished. Opening now is the second login.
                    opened.store(true, Ordering::SeqCst);
                    signed.store(true, Ordering::SeqCst);
                    tell("signed-in");
                } else {
                    opened.store(true, Ordering::SeqCst);
                    // The page is handed over and rclone is left running. Killing it
                    // here is what turned a slow browser into "the sign-in was cancelled".
                    // The local /auth address is never opened: after a login the
                    // browser asks for it again, and that second tab is another login.
                    if let Some(page) = login_page(&url) {
                        let so_far = text.lock().unwrap_or_else(|e| e.into_inner()).clone();
                        if so_far.to_ascii_lowercase().contains("got code") {
                            signed.store(true, Ordering::SeqCst);
                            tell("signed-in");
                        } else {
                            open(&page);
                        }
                    } else {
                        tell("The sign-in page could not be opened. Try the cloud again.");
                    }
                }
            }
        }
        if !signed.load(Ordering::SeqCst) {
            let so_far = text.lock().unwrap_or_else(|e| e.into_inner()).clone();
            if so_far.to_ascii_lowercase().contains("got code") {
                signed.store(true, Ordering::SeqCst);
                tell("signed-in");
            }
        }
        if started.elapsed() > AUTH_WAIT {
            let _ = child.kill();
            for reader in readers {
                let _ = reader.join();
            }
            if let Some(path) = &pid_file {
                let _ = fs::remove_file(path);
            }
            return Err("The sign-in was not finished. Try connecting again.".into());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => {
                let _ = child.kill();
                for reader in readers {
                    let _ = reader.join();
                }
                if let Some(path) = &pid_file {
                    let _ = fs::remove_file(path);
                }
                return Err(format!("rclone stopped while signing in: {e}"));
            }
        }
    };
    for reader in readers {
        let _ = reader.join();
    }
    if let Some(path) = &pid_file {
        let _ = fs::remove_file(path);
    }
    let collected = text.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if !status.success() {
        return Err(sign_in_failure(&collected));
    }
    token_from(&collected).ok_or_else(|| "rclone did not return a sign-in.".into())
}

/// True when Windows is holding rclone's sign-in port, so the window can say
/// why a permission prompt is about to appear.
pub fn auth_port_needs_help() -> bool {
    matches!(auth_port(), AuthPort::Blocked)
}

enum AuthPort {
    Free,
    Busy,
    Blocked,
    Unknown,
}

/// rclone's sign-in page has to answer on 127.0.0.1:53682. The providers
/// registered that address, so another port cannot be used.
fn auth_port() -> AuthPort {
    match std::net::TcpListener::bind(("127.0.0.1", 53682)) {
        Ok(listener) => {
            drop(listener);
            AuthPort::Free
        }
        Err(err) => {
            let raw = err.raw_os_error();
            if err.kind() == std::io::ErrorKind::AddrInUse || raw == Some(10048) {
                AuthPort::Busy
            } else if err.kind() == std::io::ErrorKind::PermissionDenied || raw == Some(10013) || raw == Some(13) {
                AuthPort::Blocked
            } else {
                AuthPort::Unknown
            }
        }
    }
}

fn sign_in_port_failed(detail: &str) -> bool {
    // The redirect notice also names port 53682. That notice is printed on a
    // normal sign-in, so the port number alone must not count as this failure.
    detail.to_ascii_lowercase().contains("failed to start auth webserver")
}

/// The redirect notice is rclone talking to someone who made their own app.
/// Orbit did not, and showing that address is what made a blocked port look
/// like a setting the player had to edit.
fn sign_in_failure(detail: &str) -> String {
    if sign_in_port_failed(detail) {
        return if cfg!(windows) {
            "Windows is holding the port the sign-in page needs. Allow the permission prompt, then try the cloud again.".into()
        } else {
            "The sign-in page could not start because its port is in use. Try again in a moment.".into()
        };
    }
    let cleaned = detail
        .lines()
        .filter(|line| !line.to_ascii_lowercase().contains("redirect url"))
        .collect::<Vec<_>>()
        .join(" ");
    public_error(cleaned.as_bytes(), "The sign-in did not finish.")
}

fn clear_stale_sign_in(config: &Path) {
    let Some(dir) = config.parent() else {
        return;
    };
    let pid_path = dir.join("sign-in.pid");
    let Ok(text) = fs::read_to_string(&pid_path) else {
        return;
    };
    let Ok(pid) = text.trim().parse::<u32>() else {
        return;
    };
    if pid == 0 || pid == std::process::id() {
        let _ = fs::remove_file(&pid_path);
        return;
    }
    if process_is_rclone(pid) {
        kill_pid(pid);
        std::thread::sleep(Duration::from_millis(300));
    }
    let _ = fs::remove_file(&pid_path);
}

#[cfg(windows)]
fn process_is_rclone(pid: u32) -> bool {
    let output = process::command("tasklist")
        .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
        .output();
    let Ok(output) = output else {
        return false;
    };
    String::from_utf8_lossy(&output.stdout).to_ascii_lowercase().contains("rclone")
}

#[cfg(not(windows))]
fn process_is_rclone(pid: u32) -> bool {
    fs::read_to_string(format!("/proc/{pid}/comm"))
        .map(|text| text.to_ascii_lowercase().contains("rclone"))
        .unwrap_or(false)
}

#[cfg(windows)]
fn kill_pid(pid: u32) {
    let _ = process::command("taskkill").args(["/PID", &pid.to_string(), "/F"]).output();
}

#[cfg(not(windows))]
fn kill_pid(pid: u32) {
    let _ = process::command("kill").arg(pid.to_string()).output();
}

/// True when something is actually listening, not merely holding the port
/// after a finished sign-in.
fn listeners_on_auth_port() -> bool {
    #[cfg(windows)]
    {
        // netstat's state word is translated. Listen is not.
        return !listening_pids().is_empty();
    }
    #[cfg(not(windows))]
    {
        for path in ["/proc/net/tcp", "/proc/net/tcp6"] {
            let Ok(text) = fs::read_to_string(path) else { continue };
            for line in text.lines().skip(1) {
                let parts: Vec<_> = line.split_whitespace().collect();
                if parts.len() < 4 || parts[3] != "0A" {
                    continue;
                }
                let Some(port) = parts[1].rsplit(':').next() else { continue };
                if u16::from_str_radix(port, 16) == Ok(53682) {
                    return true;
                }
            }
        }
        false
    }
}

/// rclone authorize started by Orbit, including one the elevated script left
/// running. That script does not write the pid file.
fn rclone_authorize_pids() -> Vec<u32> {
    #[cfg(windows)]
    {
        let script = "Get-CimInstance Win32_Process -Filter \"Name = 'rclone.exe'\" | ForEach-Object { if ($_.CommandLine -match 'authorize' -and $_.CommandLine -match 'auth-no-open-browser') { $_.ProcessId } }";
        let Ok(output) = process::command("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .output()
        else {
            return Vec::new();
        };
        return String::from_utf8_lossy(&output.stdout)
            .lines()
            .filter_map(|line| line.trim().parse().ok())
            .collect();
    }
    #[cfg(not(windows))]
    {
        let mut pids = Vec::new();
        let Ok(dir) = fs::read_dir("/proc") else {
            return pids;
        };
        for entry in dir.flatten() {
            let Some(pid) = entry.file_name().to_str().and_then(|name| name.parse::<u32>().ok()) else {
                continue;
            };
            let Ok(cmd) = fs::read(format!("/proc/{pid}/cmdline")) else {
                continue;
            };
            let text = String::from_utf8_lossy(&cmd);
            if text.contains("rclone") && text.contains("authorize") && text.contains("auth-no-open-browser") {
                pids.push(pid);
            }
        }
        pids
    }
}

fn authorize_when_port_blocked(
    bin: &Path,
    config: &Path,
    provider: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    #[cfg(windows)]
    {
        authorize_with_port_freed(bin, config, provider, client_id, client_secret, open, tell)
    }
    #[cfg(not(windows))]
    {
        let _ = (bin, config, provider, client_id, client_secret, open, tell);
        Err("The sign-in page could not start because its port is in use. Try again in a moment.".into())
    }
}

/// Windows often reserves 53682 for Hyper-V, WSL, or Docker, and then refuses
/// the bind even though nothing is listening. rclone cannot use another port:
/// the cloud services registered this one. The documented fix is to move the
/// dynamic range past it and restart the service that reserved it, then bind
/// while that reservation is gone.
#[cfg(windows)]
fn authorize_with_port_freed(
    bin: &Path,
    config: &Path,
    provider: &str,
    client_id: &str,
    client_secret: &str,
    open: &(dyn Fn(&str) + Send + Sync),
    tell: &(dyn Fn(&str) + Send + Sync),
) -> Result<String, String> {
    if !matches!(provider, "drive" | "onedrive" | "dropbox" | "box") {
        return Err("That cloud could not be signed in.".into());
    }
    let Some(dir) = config.parent() else {
        return Err("The sign-in page could not start.".into());
    };
    let script = dir.join("sign-in.ps1");
    let stdout_path = dir.join("sign-in-out.txt");
    let stderr_path = dir.join("sign-in-err.txt");
    let url_path = dir.join("sign-in-url.txt");
    for path in [&stdout_path, &stderr_path, &url_path] {
        let _ = fs::remove_file(path);
    }
    let body = sign_in_script(bin, config, provider, client_id, client_secret, &stdout_path, &stderr_path, &url_path);
    let mut bytes = vec![0xEF, 0xBB, 0xBF];
    bytes.extend(body.as_bytes());
    fs::write(&script, bytes).map_err(|e| format!("Could not prepare the sign-in. {e}"))?;

    let opened = AtomicBool::new(false);
    let signed = AtomicBool::new(false);
    let stop = AtomicBool::new(false);
    let result = std::thread::scope(|scope| {
        scope.spawn(|| {
            let started = Instant::now();
            while !stop.load(Ordering::SeqCst) && started.elapsed() < AUTH_WAIT {
                if sign_in_stopped() || (sign_in_browser_closed() && !signed.load(Ordering::SeqCst)) {
                    tell("closed");
                    SIGN_IN_CANCEL.store(true, Ordering::SeqCst);
                    for pid in rclone_authorize_pids() {
                        kill_pid(pid);
                    }
                    break;
                }
                if let Ok(text) = fs::read_to_string(&url_path) {
                    if let Some(url) = auth_url(text.trim()) {
                        if !opened.swap(true, Ordering::SeqCst) {
                            let so_far = fs::read_to_string(&stdout_path).unwrap_or_default()
                                + &fs::read_to_string(&stderr_path).unwrap_or_default();
                            if so_far.to_ascii_lowercase().contains("got code") {
                                signed.store(true, Ordering::SeqCst);
                                tell("signed-in");
                            } else if let Some(page) = login_page(&url) {
                                let so_far = fs::read_to_string(&stdout_path).unwrap_or_default()
                                    + &fs::read_to_string(&stderr_path).unwrap_or_default();
                                if so_far.to_ascii_lowercase().contains("got code") {
                                    signed.store(true, Ordering::SeqCst);
                                    tell("signed-in");
                                } else {
                                    open(&page);
                                }
                            } else {
                                tell("The sign-in page could not be opened. Try the cloud again.");
                            }
                        }
                    }
                }
                if !signed.load(Ordering::SeqCst) {
                    let so_far = fs::read_to_string(&stdout_path).unwrap_or_default()
                        + &fs::read_to_string(&stderr_path).unwrap_or_default();
                    if so_far.to_ascii_lowercase().contains("got code") {
                        signed.store(true, Ordering::SeqCst);
                        tell("signed-in");
                    }
                }
                std::thread::sleep(Duration::from_millis(200));
            }
        });
        let ran = run_elevated(&script);
        stop.store(true, Ordering::SeqCst);
        ran
    })?;
    if sign_in_stopped() {
        return Err(SIGN_IN_CLOSED.into());
    }
    if !result {
        return Err("The permission prompt was dismissed, so the sign-in port is still blocked.".into());
    }
    let collected = fs::read_to_string(&stdout_path).unwrap_or_default();
    if let Some(token) = token_from(&collected) {
        return Ok(token);
    }
    let detail = fs::read_to_string(&stderr_path).unwrap_or_default();
    Err(sign_in_failure(&detail))
}

#[cfg(windows)]
fn run_elevated(script: &Path) -> Result<bool, String> {
    let path = script.display().to_string().replace('\'', "''");
    let command = format!(
        "Start-Process -FilePath powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','{path}' -Verb RunAs -Wait"
    );
    let output = process::command("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &command])
        .output()
        .map_err(|e| format!("Windows did not show the permission prompt. {e}"))?;
    if output.status.success() {
        return Ok(true);
    }
    let detail = format!(
        "{} {}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    if detail.to_ascii_lowercase().contains("cancel") {
        return Ok(false);
    }
    Err("Windows did not free the sign-in port. Allow the permission prompt and try the cloud again.".into())
}

#[cfg(windows)]
fn sign_in_script(bin: &Path, config: &Path, provider: &str, client_id: &str, client_secret: &str, stdout_path: &Path, stderr_path: &Path, url_path: &Path) -> String {
    // Paths are PowerShell single-quoted literals. The process argument string
    // then wraps the config in double quotes, which is what Windows itself reads.
    format!(
        r#"$ErrorActionPreference = 'Continue'
$bin = {bin}
$config = {config}
$urlFile = {url}
$outFile = {stdout}
$errFile = {stderr}
netsh int ipv4 set dynamicport tcp start=53683 num=11853 | Out-Null
try {{ Stop-Service -Name winnat -Force -ErrorAction SilentlyContinue }} catch {{}}
try {{
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo.FileName = $bin
  $clientId = {client_id}
  $clientSecret = {client_secret}
  $tail = ''
  if ($clientId -and $clientSecret) {{ $tail = ' "' + $clientId.Replace('"','') + '" "' + $clientSecret.Replace('"','') + '"' }}
  $p.StartInfo.Arguments = '--config "' + $config.Replace('"','') + '" --auto-confirm authorize --auth-no-open-browser {provider}' + $tail
  $p.StartInfo.UseShellExecute = $false
  $p.StartInfo.RedirectStandardOutput = $true
  $p.StartInfo.RedirectStandardError = $true
  $p.StartInfo.CreateNoWindow = $true
  $null = $p.Start()
  $out = New-Object System.Text.StringBuilder
  $err = New-Object System.Text.StringBuilder
  $p.add_OutputDataReceived([System.Diagnostics.DataReceivedEventHandler] {{
    param($sender, $e)
    if ($e.Data) {{ [void]$out.AppendLine($e.Data) }}
  }})
  $p.add_ErrorDataReceived([System.Diagnostics.DataReceivedEventHandler] {{
    param($sender, $e)
    if (-not $e.Data) {{ return }}
    [void]$err.AppendLine($e.Data)
    $found = [regex]::Match($e.Data, 'https?://\S+/auth\?\S*state=\S*')
    if ($found.Success) {{
      $url = $found.Value.TrimEnd('.', ',', [char]34, [char]39)
      Set-Content -LiteralPath $urlFile -Value $url -Encoding ascii
    }}
  }})
  $p.BeginOutputReadLine()
  $p.BeginErrorReadLine()
  Start-Sleep -Seconds 1
  try {{ Start-Service -Name winnat -ErrorAction SilentlyContinue }} catch {{}}
  if (-not $p.WaitForExit(300000)) {{ try {{ $p.Kill() }} catch {{}} }}
  Set-Content -LiteralPath $outFile -Value $out.ToString() -Encoding utf8
  Set-Content -LiteralPath $errFile -Value $err.ToString() -Encoding utf8
  exit 0
}} finally {{
  try {{ Start-Service -Name winnat -ErrorAction SilentlyContinue }} catch {{}}
}}
"#,
        bin = ps_single(&bin.display().to_string()),
        config = ps_single(&config.display().to_string()),
        provider = provider,
        client_id = ps_single(client_id),
        client_secret = ps_single(client_secret),
        url = ps_single(&url_path.display().to_string()),
        stdout = ps_single(&stdout_path.display().to_string()),
        stderr = ps_single(&stderr_path.display().to_string()),
    )
}

#[cfg(windows)]
fn ps_single(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn read_auth(
    stream: impl Read + Send + 'static,
    text: &Arc<Mutex<String>>,
    link: &Arc<Mutex<Option<String>>>,
) -> std::thread::JoinHandle<()> {
    let text = Arc::clone(text);
    let link = Arc::clone(link);
    std::thread::spawn(move || collect_auth(stream, &text, &link))
}

fn collect_auth(stream: impl Read, text: &Mutex<String>, link: &Mutex<Option<String>>) {
    let reader = BufReader::new(stream);
    for line in reader.lines().map_while(Result::ok) {
        if link.lock().unwrap_or_else(|e| e.into_inner()).is_none() {
            if let Some(url) = auth_url(&line) {
                *link.lock().unwrap_or_else(|e| e.into_inner()) = Some(url);
            }
        }
        let mut buf = text.lock().unwrap_or_else(|e| e.into_inner());
        buf.push_str(&line);
        buf.push('\n');
    }
}

/// The page rclone asks the browser to open.
///
/// A notice on the line before that names the redirect address,
/// `http://127.0.0.1:53682/` or `http://localhost:53682/`. Opening that address
/// hits the local page with no code, and rclone treats it as a failed login.
/// The real page is the one with `/auth` and `state=`.
fn auth_url(line: &str) -> Option<String> {
    line.split_whitespace()
        .map(|word| word.trim_matches(|c: char| matches!(c, '"' | '\'' | ',' | '<' | '>' | '(' | ')' | '`')))
        .find(|word| {
            let lower = word.to_ascii_lowercase();
            (lower.starts_with("http://") || lower.starts_with("https://"))
                && lower.contains("/auth")
                && lower.contains("state=")
        })
        .map(|word| word.trim_end_matches('.').to_string())
}

/// The provider's own login page, not rclone's local redirect.
///
/// Opening `http://127.0.0.1:53682/auth?state=` makes the browser follow a
/// temporary redirect. After the account is accepted, that redirect is
/// requested again and a second tab asks for the login once more.
fn login_page(local: &str) -> Option<String> {
    if !is_local_auth(local) {
        return Some(local.to_string());
    }
    for _ in 0..20 {
        if let Some(url) = redirect_of(local) {
            if !is_local_auth(&url) {
                return Some(url);
            }
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    None
}

fn is_local_auth(url: &str) -> bool {
    // The host has to be the local sign-in page. A provider login also contains
    // `/auth` and `state=`, and its redirect address names this port, so a
    // substring check treated that login page as the local redirect and opened
    // the local page anyway. That is the tab that asks for the login again.
    let lower = url.to_ascii_lowercase();
    let local = lower.starts_with("http://127.0.0.1:53682")
        || lower.starts_with("http://localhost:53682")
        || lower.starts_with("http://[::1]:53682")
        || lower.starts_with("https://127.0.0.1:53682")
        || lower.starts_with("https://localhost:53682");
    local && lower.contains("/auth") && lower.contains("state=")
}

fn redirect_of(local: &str) -> Option<String> {
    let path = local
        .split_once("://")
        .and_then(|(_, rest)| rest.find('/').map(|index| &rest[index..]))
        .unwrap_or("/");
    let mut stream = std::net::TcpStream::connect_timeout(
        &std::net::SocketAddr::from(([127, 0, 0, 1], 53682)),
        Duration::from_millis(400),
    )
    .ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    stream.set_write_timeout(Some(Duration::from_secs(2))).ok()?;
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:53682\r\nConnection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).ok()?;
    let mut buf = String::new();
    stream.read_to_string(&mut buf).ok()?;
    let header = buf.split("\r\n\r\n").next().unwrap_or(&buf);
    location_from(header)
}

fn location_from(header: &str) -> Option<String> {
    for line in header.lines() {
        let Some((name, value)) = line.split_once(':') else { continue };
        if name.eq_ignore_ascii_case("location") {
            let url = value.trim();
            if url.starts_with("http://") || url.starts_with("https://") {
                return Some(url.to_string());
            }
        }
    }
    None
}

fn token_from(stdout: &str) -> Option<String> {
    let start = stdout.find('{')?;
    let end = stdout.rfind('}')?;
    if end < start {
        return None;
    }
    let token = stdout[start..=end].trim().to_string();
    if token.is_empty() { None } else { Some(token) }
}

fn obscure(bin: &Path, password: &str) -> Result<String, String> {
    let output = rclone(bin, None)
        .arg("obscure")
        .arg(password)
        .output()
        .map_err(|_| "Could not save that password.".to_string())?;
    if !output.status.success() {
        return Err("Could not save that password.".into());
    }
    let obscured = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if obscured.is_empty() {
        return Err("Could not save that password.".into());
    }
    Ok(obscured)
}

fn mkdir(bin: &Path, config: Option<&Path>, remote: &str, folder: &str) -> Result<(), String> {
    let output = with_quota_retry(|| {
        rclone(bin, config)
            .args(["mkdir", &format!("{remote}:{folder}")])
            .output()
            .map_err(|e| format!("Could not reach that cloud: {e}"))
    })?;
    if output.status.success() {
        return Ok(());
    }
    Err(public_error(&output.stderr, "rclone could not reach that cloud."))
}

fn delete_named(bin: &Path, config: &Path, name: &str) -> Result<(), String> {
    if !config.is_file() {
        return Ok(());
    }
    let output = rclone(bin, Some(config))
        .args(["config", "delete", name])
        .output()
        .map_err(|e| e.to_string())?;
    if output.status.success() {
        return Ok(());
    }
    let detail = String::from_utf8_lossy(&output.stderr).to_lowercase();
    if detail.contains("not found") || detail.contains("doesn't exist") || detail.contains("does not exist") {
        return Ok(());
    }
    Err(public_error(&output.stderr, "Could not forget that cloud."))
}

fn rclone(bin: &Path, config: Option<&Path>) -> std::process::Command {
    let mut cmd = process::command(bin);
    cmd.stdin(Stdio::null());
    if let Some(config) = config {
        cmd.env("RCLONE_CONFIG", config);
    }
    cmd
}

fn config_path(data_dir: &Path) -> Result<PathBuf, String> {
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    Ok(data_dir.join("rclone.conf"))
}

fn binary(data_dir: &Path) -> Option<PathBuf> {
    let own = data_dir.join("tools").join(binary_name());
    if own.is_file() {
        return Some(own);
    }
    which(binary_name())
}

fn which(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

/// The current rclone release, as published next to the download.
async fn latest_release() -> Option<String> {
    let client = reqwest::Client::builder()
        .user_agent(concat!("Orbit/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(8))
        .build()
        .ok()?;
    let text = client
        .get("https://downloads.rclone.org/version.txt")
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .text()
        .await
        .ok()?;
    let line = text.lines().next()?.trim();
    if version_parts(line).is_some() { Some(line.to_string()) } else { None }
}

fn version_parts(text: &str) -> Option<(u64, u64, u64)> {
    let start = text.find('v')?;
    let rest = text.get(start + 1..)?;
    let mut nums = rest.split(|c: char| !c.is_ascii_digit());
    let major = nums.next()?.parse::<u64>().ok()?;
    let minor = nums.next()?.parse::<u64>().ok()?;
    let patch = nums.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

fn version_newer(latest: &str, current: &str) -> bool {
    match (version_parts(latest), version_parts(current)) {
        (Some(latest), Some(current)) => latest > current,
        _ => false,
    }
}

fn version_of(bin: &Path) -> Option<String> {
    let output = process::command(bin).arg("version").output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .next()
        .map(|line| line.trim().to_string())
        .filter(|line| !line.is_empty())
}

fn binary_name() -> &'static str {
    if cfg!(windows) { "rclone.exe" } else { "rclone" }
}

fn archive_name() -> Result<&'static str, String> {
    let name = if cfg!(windows) && cfg!(target_arch = "x86_64") {
        "rclone-current-windows-amd64.zip"
    } else if cfg!(windows) && cfg!(target_arch = "aarch64") {
        "rclone-current-windows-arm64.zip"
    } else if cfg!(target_os = "linux") && cfg!(target_arch = "x86_64") {
        "rclone-current-linux-amd64.zip"
    } else if cfg!(target_os = "linux") && cfg!(target_arch = "aarch64") {
        "rclone-current-linux-arm64.zip"
    } else {
        return Err("Cloud saves are not set up for this system.".into());
    };
    if allowed_archive(name) {
        Ok(name)
    } else {
        Err("Cloud saves are not set up for this system.".into())
    }
}

fn allowed_archive(name: &str) -> bool {
    matches!(
        name,
        "rclone-current-windows-amd64.zip"
            | "rclone-current-windows-arm64.zip"
            | "rclone-current-linux-amd64.zip"
            | "rclone-current-linux-arm64.zip"
    )
}

async fn download(url: &str, dest: &Path) -> Result<(), String> {
    let name = url.rsplit('/').next().unwrap_or("");
    if !url.starts_with("https://downloads.rclone.org/rclone-current-") || !allowed_archive(name) {
        return Err("Orbit will not download rclone from anywhere else.".into());
    }
    let client = reqwest::Client::builder()
        .user_agent(concat!("Orbit/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Could not download rclone: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Could not download rclone ({}).", response.status()));
    }
    if response.content_length().is_some_and(|len| len > FETCH_CAP) {
        return Err("The rclone download was larger than expected.".into());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("The rclone download stopped: {e}"))?;
    if bytes.len() as u64 > FETCH_CAP {
        return Err("The rclone download was larger than expected.".into());
    }
    let mut file = fs::File::create(dest).map_err(|e| e.to_string())?;
    file.write_all(&bytes).map_err(|e| e.to_string())?;
    Ok(())
}

fn unpack(archive: &Path, dest: &Path) -> Result<(), String> {
    fs::create_dir_all(dest).map_err(|e| format!("Could not unpack rclone: {e}"))?;
    let mut unzip = process::command("unzip");
    unzip.args(["-o", "-q"]).arg(archive).arg("-d").arg(dest);
    if ran(&mut unzip) {
        return Ok(());
    }
    let mut python = process::command("python3");
    python
        .args(["-c", "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])"])
        .arg(archive)
        .arg(dest);
    if ran(&mut python) {
        return Ok(());
    }
    let mut tar = process::command("tar");
    tar.args(["-xf"]).arg(archive).arg("-C").arg(dest);
    if ran(&mut tar) {
        return Ok(());
    }
    Err("Could not unpack rclone. unzip, python3, or tar is needed.".into())
}

fn ran(cmd: &mut std::process::Command) -> bool {
    cmd.stdin(Stdio::null())
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

fn find_binary(root: &Path) -> Option<PathBuf> {
    find_named(root, binary_name(), 0)
}

fn find_named(root: &Path, name: &str, depth: u8) -> Option<PathBuf> {
    if depth > 4 || !root.is_dir() {
        return None;
    }
    let direct = root.join(name);
    if direct.is_file() {
        return Some(direct);
    }
    let entries = fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(found) = find_named(&path, name, depth + 1) {
                return Some(found);
            }
        }
    }
    None
}

#[cfg(unix)]
fn set_mode(path: &Path, mode: u32) {
    use std::os::unix::fs::PermissionsExt;
    let _ = fs::set_permissions(path, fs::Permissions::from_mode(mode));
}

#[cfg(not(unix))]
fn set_mode(_path: &Path, _mode: u32) {}

fn copy_games(
    bin: &Path,
    config: Option<&Path>,
    data_dir: &Path,
    backup_root: Option<&str>,
    remote: &str,
    folder: &str,
    games: &[CloudGame],
) -> Result<String, String> {
    if games.is_empty() {
        return Err("Choose a game first.".into());
    }
    let source = saves::root_of(data_dir, backup_root);
    let mut sent = 0usize;
    let mut missing = Vec::new();
    let mut failed = Vec::new();
    for game in games {
        note_game(&game.title);
        match send_live_save(bin, config, remote, folder, game) {
            Ok(true) => {
                sent += 1;
                continue;
            }
            Ok(false) => {}
            Err(err) if stops_the_batch(&err) => return batch_stopped(sent, err),
            Err(_) => {
                failed.push(game.title.clone());
                continue;
            }
        }
        let relatives = saves::existing_relatives(
            data_dir,
            backup_root,
            &game.id,
            &game.title,
            game.publisher.as_deref(),
        );
        if relatives.is_empty() {
            missing.push(game.title.clone());
            continue;
        }
        let mut copied = false;
        for relative in relatives {
            let Some(relative) = safe_relative(&relative) else {
                continue;
            };
            let local = under(&source, &relative);
            if !local.is_dir() {
                continue;
            }
            match run_copy(bin, config, &local.to_string_lossy(), &format!("{remote}:{folder}/{relative}")) {
                Ok(()) => copied = true,
                Err(err) if stops_the_batch(&err) => return batch_stopped(sent, err),
                Err(_) => {}
            }
        }
        if copied {
            sent += 1;
        } else {
            missing.push(game.title.clone());
        }
    }
    if sent == 0 {
        return Err(if missing.len() == 1 {
            format!("Orbit could not find a save folder for {}.", missing[0])
        } else if !failed.is_empty() {
            format!("Orbit could not send {}.", failed.join(", "))
        } else {
            "Orbit could not find a save folder to send.".into()
        });
    }
    let mut message = format!("Sent {sent} {}.", if sent == 1 { "game" } else { "games" });
    if !missing.is_empty() {
        message.push_str(&format!(" These had no folder yet: {}.", missing.join(", ")));
    }
    if !failed.is_empty() {
        message.push_str(&format!(" These did not go: {}.", failed.join(", ")));
    }
    Ok(message)
}

fn stops_the_batch(err: &str) -> bool {
    let lower = err.to_ascii_lowercase();
    lower.contains("google is limiting") || lower.contains("quota exceeded") || lower.contains("shared sign-in")
}

fn batch_stopped(sent: usize, err: String) -> Result<String, String> {
    if sent == 0 {
        Err(err)
    } else {
        Err(format!(
            "Sent {sent} {} before the cloud stopped the rest. {err}",
            if sent == 1 { "game" } else { "games" }
        ))
    }
}

const CLOUD_MISSING: &str = "cloud-copy-missing";

/// Bring the chosen games down and put them back into their save folders.
fn restore_games(
    bin: &Path,
    config: Option<&Path>,
    data_dir: &Path,
    backup_root: Option<&str>,
    remote: &str,
    folder: &str,
    games: &[CloudGame],
) -> Result<String, String> {
    if games.is_empty() {
        return Err("Choose a game to restore.".into());
    }
    let source = saves::root_of(data_dir, backup_root);
    fs::create_dir_all(&source).map_err(|e| format!("Could not create the copies folder: {e}"))?;
    let mut restored = Vec::new();
    let mut kept_only = Vec::new();
    let mut missing = Vec::new();
    for game in games {
        note_game(&game.title);
        let brought = match bring_down(bin, config, data_dir, backup_root, &source, remote, folder, game) {
            Ok(path) => path,
            Err(err) if stops_the_batch(&err) => {
                return if restored.is_empty() && kept_only.is_empty() {
                    Err(err)
                } else {
                    Err(format!("Restored {} games before the cloud stopped the rest. {err}", restored.len()))
                };
            }
            Err(_) => {
                missing.push(game.title.clone());
                continue;
            }
        };
        let Some(temp) = brought else {
            missing.push(game.title.clone());
            continue;
        };
        let saved = match game.dir.as_deref().map(str::trim).filter(|path| !path.is_empty()) {
            Some(dir) => {
                let dest = PathBuf::from(dir);
                if dest.starts_with(&source) {
                    let _ = fs::remove_dir_all(&temp);
                    return Err("That folder is a backup Orbit already made, not the game's saves.".into());
                }
                let put = saves::put_back(&temp, &dest);
                let _ = fs::remove_dir_all(&temp);
                if put.is_err() {
                    missing.push(game.title.clone());
                    continue;
                }
                true
            }
            None => {
                let _ = fs::remove_dir_all(&temp);
                false
            }
        };
        if saved {
            restored.push(game.title.clone());
        } else {
            kept_only.push(game.title.clone());
        }
    }
    if restored.is_empty() && kept_only.is_empty() {
        return Err(if missing.len() == 1 {
            format!("Orbit could not find a cloud copy for {}.", missing[0])
        } else {
            "Orbit could not find a cloud copy for the chosen games.".into()
        });
    }
    let mut message = if restored.len() == 1 && kept_only.is_empty() && missing.is_empty() {
        format!("Restored {}.", restored[0])
    } else if restored.len() == 1 {
        format!("Restored {}.", restored[0])
    } else if restored.len() > 1 {
        format!("Restored {} games.", restored.len())
    } else {
        "Brought the copies down onto this PC.".into()
    };
    if !kept_only.is_empty() {
        message.push_str(&format!(
            " These had no save folder, so they were not put back into the game: {}.",
            kept_only.join(", ")
        ));
    }
    if !missing.is_empty() {
        message.push_str(&format!(" No cloud copy for: {}.", missing.join(", ")));
    }
    Ok(message)
}

/// Download one game. The returned folder is temporary and still holds the files.
fn bring_down(
    bin: &Path,
    config: Option<&Path>,
    data_dir: &Path,
    backup_root: Option<&str>,
    source: &Path,
    remote: &str,
    folder: &str,
    game: &CloudGame,
) -> Result<Option<PathBuf>, String> {
    let places = restore_places(data_dir, backup_root, game);
    for (index, relative) in places.iter().enumerate() {
        let Some(relative) = safe_relative(relative) else {
            continue;
        };
        let temp = std::env::temp_dir().join(format!("orbit-restore-{}-{index}", std::process::id()));
        let _ = fs::remove_dir_all(&temp);
        fs::create_dir_all(&temp).map_err(|e| format!("Could not prepare the restore: {e}"))?;
        let remote_path = format!("{remote}:{folder}/{relative}");
        match download_copy(bin, config, &remote_path, &temp.to_string_lossy()) {
            Ok(()) if has_save_files(&temp) => {
                let local = under(source, &relative);
                if let Err(err) = saves::keep_downloaded(&temp, &local) {
                    let _ = fs::remove_dir_all(&temp);
                    return Err(err);
                }
                return Ok(Some(temp));
            }
            Ok(()) => {
                let _ = fs::remove_dir_all(&temp);
            }
            Err(err) if err == CLOUD_MISSING => {
                let _ = fs::remove_dir_all(&temp);
            }
            Err(err) => {
                let _ = fs::remove_dir_all(&temp);
                return Err(err);
            }
        }
    }
    Ok(None)
}

fn restore_places(data_dir: &Path, backup_root: Option<&str>, game: &CloudGame) -> Vec<String> {
    let mut places = Vec::new();
    if let Some(dir) = game.dir.as_deref().map(str::trim).filter(|path| !path.is_empty()) {
        places.push(saves::cloud_place(&game.title, game.publisher.as_deref(), Path::new(dir)));
    }
    places.extend(saves::backup_places(&game.title, game.publisher.as_deref(), &game.id));
    places.extend(saves::existing_relatives(
        data_dir,
        backup_root,
        &game.id,
        &game.title,
        game.publisher.as_deref(),
    ));
    let mut seen = std::collections::HashSet::new();
    places.retain(|place| safe_relative(place).is_some() && seen.insert(place.clone()));
    places
}

fn has_save_files(dir: &Path) -> bool {
    fn walk(dir: &Path, depth: i32) -> bool {
        if depth > 8 || !dir.is_dir() {
            return false;
        }
        let Ok(entries) = fs::read_dir(dir) else {
            return false;
        };
        for entry in entries.flatten() {
            let name = entry.file_name();
            if name == "note.txt" || name == ".orbit-note" {
                continue;
            }
            let path = entry.path();
            if path.is_dir() {
                if walk(&path, depth + 1) {
                    return true;
                }
            } else if path.is_file() {
                return true;
            }
        }
        false
    }
    walk(dir, 0)
}

/// Send the game's own save folder. A local backup is not required.
fn send_live_save(bin: &Path, config: Option<&Path>, remote: &str, folder: &str, game: &CloudGame) -> Result<bool, String> {
    let Some(dir) = game.dir.as_deref().map(str::trim).filter(|path| !path.is_empty()) else {
        return Ok(false);
    };
    let path = PathBuf::from(dir);
    if !path.is_dir() {
        return Ok(false);
    }
    let relative = saves::cloud_place(&game.title, game.publisher.as_deref(), &path);
    let Some(relative) = safe_relative(&relative) else {
        return Err("That save folder could not be named on the cloud.".into());
    };
    let dest = format!("{remote}:{folder}/{relative}");
    run_copy(bin, config, &path.to_string_lossy(), &dest)?;
    // The live folder has no note. A local copy writes one beside the saves,
    // and a cloud send should carry the same file.
    send_note(bin, config, &dest, &saves::backup_note(&game.title, game.publisher.as_deref(), &path))?;
    Ok(true)
}

fn send_note(bin: &Path, config: Option<&Path>, dest_dir: &str, note: &str) -> Result<(), String> {
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let file = std::env::temp_dir().join(format!("orbit-note-{}-{n}.txt", std::process::id()));
    fs::write(&file, note).map_err(|e| format!("Could not write the note: {e}"))?;
    let sent = run_copyto(bin, config, &file.to_string_lossy(), &format!("{dest_dir}/note.txt"));
    let _ = fs::remove_file(&file);
    sent
}

fn run_copy(bin: &Path, config: Option<&Path>, from: &str, to: &str) -> Result<(), String> {
    run_rclone_copy(bin, config, "copy", from, to, true)
}

fn run_copyto(bin: &Path, config: Option<&Path>, from: &str, to: &str) -> Result<(), String> {
    run_rclone_copy(bin, config, "copyto", from, to, true)
}

fn run_rclone_copy(bin: &Path, config: Option<&Path>, command: &str, from: &str, to: &str, update: bool) -> Result<(), String> {
    let output = rclone_transfer(bin, config, command, from, to, update)?;
    if output.status.success() {
        Ok(())
    } else {
        Err(copy_error(&output.stdout, &output.stderr))
    }
}

/// A download that should replace older files. A missing folder is not fatal:
/// the caller tries the next place this game may have been stored.
fn download_copy(bin: &Path, config: Option<&Path>, from: &str, to: &str) -> Result<(), String> {
    let output = rclone_transfer(bin, config, "copy", from, to, false)?;
    if output.status.success() {
        return Ok(());
    }
    if is_missing_remote(&output.stdout, &output.stderr) {
        return Err(CLOUD_MISSING.into());
    }
    Err(copy_error(&output.stdout, &output.stderr))
}

fn rclone_transfer(
    bin: &Path,
    config: Option<&Path>,
    command: &str,
    from: &str,
    to: &str,
    update: bool,
) -> Result<std::process::Output, String> {
    // The shared Drive client often answers 403 while opening the folder, before
    // any file is copied. `--retries` does not cover that, so Orbit waits and
    // tries the whole command again.
    //
    // `--quiet` is left off on purpose. A quiet copy looks frozen. Stats once a
    // second are what the corner ring fills from, and the error text still drops
    // those lines.
    with_quota_retry(|| {
        let mut cmd = rclone(bin, config);
        cmd.arg(command);
        if update {
            cmd.arg("--update");
        }
        cmd.args([
            "--stats",
            "1s",
            "--stats-one-line",
            "--retries",
            "3",
            "--retries-sleep",
            "10s",
            "--low-level-retries",
            "10",
            "--tpslimit",
            "5",
            "--tpslimit-burst",
            "1",
            "--",
        ])
        .arg(from)
        .arg(to);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| format!("Could not start rclone: {e}"))?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let out_thread = stdout.map(|pipe| std::thread::spawn(move || read_cloud_pipe(pipe, false)));
        let err_thread = stderr.map(|pipe| std::thread::spawn(move || read_cloud_pipe(pipe, true)));
        let status = child.wait().map_err(|e| format!("rclone did not finish: {e}"));
        let stdout = out_thread.and_then(|handle| handle.join().ok()).unwrap_or_default();
        let stderr = err_thread.and_then(|handle| handle.join().ok()).unwrap_or_default();
        Ok(std::process::Output {
            status: status?,
            stdout,
            stderr,
        })
    })
}

fn read_cloud_pipe(pipe: impl Read, progress: bool) -> Vec<u8> {
    let mut reader = BufReader::new(pipe);
    let mut all = Vec::new();
    let mut pending = Vec::new();
    let mut chunk = [0u8; 2048];
    loop {
        let n = match reader.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        all.extend_from_slice(&chunk[..n]);
        if !progress {
            continue;
        }
        pending.extend_from_slice(&chunk[..n]);
        while let Some(pos) = pending.iter().position(|byte| *byte == b'\n' || *byte == b'\r') {
            let line = String::from_utf8_lossy(&pending[..pos]).trim().to_string();
            pending.drain(..=pos);
            if !line.is_empty() {
                note_stats_line(&line);
            }
        }
    }
    if progress && !pending.is_empty() {
        let line = String::from_utf8_lossy(&pending).trim().to_string();
        if !line.is_empty() {
            note_stats_line(&line);
        }
    }
    all
}

/// Google's shared Drive app is limited per minute. A short wait often clears it.
fn with_quota_retry<F>(mut run: F) -> Result<std::process::Output, String>
where
    F: FnMut() -> Result<std::process::Output, String>,
{
    const WAITS: [u64; 3] = [0, 30, 60];
    let mut last = None;
    for (attempt, wait) in WAITS.iter().enumerate() {
        if *wait > 0 {
            note_wait("Waiting for Google Drive, then trying again.");
            std::thread::sleep(Duration::from_secs(*wait));
        }
        let output = run()?;
        let again = !output.status.success()
            && is_drive_quota(&output.stdout, &output.stderr)
            && attempt + 1 < WAITS.len();
        if !again {
            return Ok(output);
        }
        last = Some(output);
    }
    Ok(last.expect("a quota retry always runs once"))
}

fn show_remote(bin: &Path, config: Option<&Path>, name: &str) -> Result<String, String> {
    let output = rclone(bin, config)
        .args(["config", "show", name])
        .output()
        .map_err(|e| format!("Could not read that cloud: {e}"))?;
    if !output.status.success() {
        return Err(public_error(&output.stderr, "That cloud is not connected."));
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !text.contains('[') {
        return Err("That cloud is not connected.".into());
    }
    Ok(text)
}

fn config_for(data_dir: &Path, own: bool) -> Result<Option<PathBuf>, String> {
    if own {
        return Ok(None);
    }
    let path = config_path(data_dir)?;
    if !path.is_file() {
        return Err("Connect a cloud first.".into());
    }
    Ok(Some(path))
}

fn orbit_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    let safe = !name.is_empty()
        && name.len() <= 40
        && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        && !name.starts_with('-')
        && !name.ends_with('-')
        && !name.contains("--");
    if safe && (name == "orbit" || name.starts_with("orbit-")) {
        return Ok(name);
    }
    Err("That cloud could not be saved.".into())
}

fn checked_remote(name: &str) -> Result<&str, String> {
    let name = name.trim().trim_end_matches(':');
    if name.is_empty() || name.contains(['/', '\\', ':', '\0']) {
        return Err("That cloud is not connected.".into());
    }
    Ok(name)
}

fn clean_folder(folder: &str) -> Result<String, String> {
    let folder = folder.trim().replace('\\', "/");
    let folder = folder.trim_matches('/');
    if folder.is_empty() {
        return Ok("Orbit".into());
    }
    if folder.contains(':') || folder.contains('\0') {
        return Err("That path cannot be used on the cloud.".into());
    }
    if folder.split('/').any(|part| part.is_empty() || part == "." || part == "..") {
        return Err("That path cannot be used on the cloud.".into());
    }
    Ok(folder.to_string())
}

fn safe_relative(relative: &str) -> Option<String> {
    let relative = relative.replace('\\', "/");
    let relative = relative.trim_matches('/');
    if relative.is_empty() || relative.split('/').any(|part| part.is_empty() || part == "." || part == "..") {
        return None;
    }
    Some(relative.to_string())
}

fn under(root: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .filter(|part| !part.is_empty())
        .fold(root.to_path_buf(), |path, part| path.join(part))
}

struct IniSection {
    name: String,
    lines: Vec<String>,
}

fn parse_ini(text: &str) -> (Vec<String>, Vec<IniSection>) {
    let mut preamble = Vec::new();
    let mut sections = Vec::new();
    let mut current: Option<IniSection> = None;
    for line in text.lines() {
        if let Some(name) = section_header(line) {
            if let Some(section) = current.take() {
                sections.push(section);
            }
            current = Some(IniSection { name, lines: vec![line.to_string()] });
        } else if let Some(section) = current.as_mut() {
            section.lines.push(line.to_string());
        } else {
            preamble.push(line.to_string());
        }
    }
    if let Some(section) = current {
        sections.push(section);
    }
    (preamble, sections)
}

fn section_header(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.len() > 2 {
        let name = trimmed[1..trimmed.len() - 1].trim();
        if !name.is_empty() {
            return Some(name.to_string());
        }
    }
    None
}

fn write_ini(preamble: &[String], sections: &[IniSection]) -> String {
    let mut out = String::new();
    for line in preamble {
        out.push_str(line);
        out.push('\n');
    }
    for section in sections {
        for line in &section.lines {
            out.push_str(line);
            out.push('\n');
        }
        out.push('\n');
    }
    out
}

fn has_section(text: &str, name: &str) -> bool {
    parse_ini(text).1.iter().any(|section| section.name == name)
}

fn rename_remote_text(text: &str, from: &str, to: &str) -> String {
    let (preamble, mut sections) = parse_ini(text);
    sections.retain(|section| section.name != to);
    for section in &mut sections {
        if section.name == from {
            section.name = to.to_string();
            if let Some(header) = section.lines.first_mut() {
                *header = format!("[{to}]");
            }
        }
    }
    write_ini(&preamble, &sections)
}

fn kind_in(text: &str) -> Option<String> {
    for line in text.lines() {
        let line = line.trim();
        let Some(rest) = line.strip_prefix("type") else {
            continue;
        };
        let Some(rest) = rest.trim().strip_prefix('=') else {
            continue;
        };
        let rest = rest.trim();
        if !rest.is_empty() {
            return Some(rest.to_string());
        }
    }
    None
}

fn kind_in_section(text: &str, name: &str) -> Option<String> {
    let section = parse_ini(text).1.into_iter().find(|section| section.name == name)?;
    kind_in(&section.lines.join("\n"))
}

fn retitle(section: &str, from: &str, to: &str) -> String {
    let mut lines = section.lines();
    let header = lines.next().unwrap_or("");
    let header = if header.trim() == format!("[{from}]") {
        format!("[{to}]")
    } else {
        header.to_string()
    };
    let mut out = header;
    out.push('\n');
    for line in lines {
        out.push_str(line);
        out.push('\n');
    }
    out
}

fn unused_name(text: &str, preferred: &str) -> String {
    if has_section(text, preferred) {
        format!("{preferred}-2")
    } else {
        preferred.to_string()
    }
}

fn kind_of_label(provider: &str) -> Option<String> {
    match provider {
        "Google Drive" | "drive" => Some("drive".into()),
        "OneDrive" | "onedrive" => Some("onedrive".into()),
        "Dropbox" | "dropbox" => Some("dropbox".into()),
        "Box" | "box" => Some("box".into()),
        "MEGA" | "mega" => Some("mega".into()),
        "Proton Drive" | "protondrive" => Some("protondrive".into()),
        "WebDAV" | "webdav" => Some("webdav".into()),
        "FTP" | "ftp" => Some("ftp".into()),
        "SFTP" | "sftp" => Some("sftp".into()),
        "SMB" | "smb" => Some("smb".into()),
        _ => None,
    }
}

fn remote_kind(data_dir: &Path, remote: &str, own: bool) -> Option<String> {
    let remote = checked_remote(remote).ok()?;
    let bin = binary(data_dir)?;
    let config = config_for(data_dir, own).ok()?;
    let output = rclone(&bin, config.as_deref()).args(["config", "show", remote]).output().ok()?;
    if !output.status.success() {
        return None;
    }
    kind_in(&String::from_utf8_lossy(&output.stdout))
}

fn label_of(provider: &str) -> &'static str {
    match provider {
        "drive" => "Google Drive",
        "onedrive" => "OneDrive",
        "dropbox" => "Dropbox",
        "box" => "Box",
        "mega" => "MEGA",
        "protondrive" => "Proton Drive",
        "webdav" => "WebDAV",
        "ftp" => "FTP",
        "sftp" => "SFTP",
        "smb" => "SMB",
        _ => "Cloud",
    }
}

/// A short reason for the player. A token or a password must not ride along in it.
fn public_error(bytes: &[u8], fallback: &str) -> String {
    if is_drive_quota(b"", bytes) {
        return drive_quota_message();
    }
    let detail = useful_detail(bytes);
    if detail.is_empty() {
        fallback.into()
    } else {
        format!("{fallback} {detail}")
    }
}

/// The shared Google client prints a notice on every command. It is not the
/// failure, and at 180 characters it was the only thing the player could see.
fn copy_error(stdout: &[u8], stderr: &[u8]) -> String {
    if is_drive_quota(stdout, stderr) {
        return drive_quota_message();
    }
    let detail = useful_detail(stderr);
    let other = useful_detail(stdout);
    let combined = match (detail.is_empty(), other.is_empty()) {
        (false, false) => format!("{detail} {other}"),
        (false, true) => detail,
        (true, false) => other,
        (true, true) => String::new(),
    };
    if combined.is_empty() {
        let raw = format!("{} {}", String::from_utf8_lossy(stderr), String::from_utf8_lossy(stdout));
        if is_shared_client_notice(&raw) {
            return "Google Drive's shared sign-in did not work. https://rclone.org/drive/#making-your-own-client-id".into();
        }
        return "rclone did not finish.".into();
    }
    let combined: String = combined.chars().take(240).collect();
    format!("rclone did not finish. {combined}")
}

fn useful_detail(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let lines: Vec<String> = text
        .lines()
        .map(str::trim)
        .filter(|line| {
            let lower = line.to_ascii_lowercase();
            !line.is_empty()
                && !is_shared_client_notice(line)
                && !lower.contains(" notice:")
                && !lower.starts_with("notice:")
                && !lower.contains("transferred:")
        })
        .map(strip_secret)
        .filter(|line| !line.is_empty())
        .collect();
    let preferred: Vec<&str> = lines
        .iter()
        .map(String::as_str)
        .filter(|line| {
            let lower = line.to_ascii_lowercase();
            lower.contains("error") || lower.contains("failed") || lower.contains("fatal") || lower.contains("denied")
        })
        .collect();
    let chosen: Vec<&str> = if preferred.is_empty() {
        lines.iter().map(String::as_str).collect()
    } else {
        preferred
    };
    chosen.join(" ").chars().take(240).collect()
}

fn is_shared_client_notice(line: &str) -> bool {
    let lower = line.to_ascii_lowercase();
    lower.contains("shared") && lower.contains("client_id")
}

/// A 403 on the shared client while opening the folder. The "root directory"
/// line is that refusal, not a missing game folder.
fn is_missing_remote(stdout: &[u8], stderr: &[u8]) -> bool {
    if is_drive_quota(stdout, stderr) {
        return false;
    }
    let text = format!("{} {}", String::from_utf8_lossy(stderr), String::from_utf8_lossy(stdout));
    let lower = text.to_ascii_lowercase();
    lower.contains("directory not found")
        || lower.contains("doesn't exist")
        || lower.contains("does not exist")
        || lower.contains("object not found")
        || lower.contains("not found")
}

fn is_drive_quota(stdout: &[u8], stderr: &[u8]) -> bool {
    let text = format!("{} {}", String::from_utf8_lossy(stderr), String::from_utf8_lossy(stdout));
    let lower = text.to_ascii_lowercase();
    lower.contains("quota exceeded")
        || lower.contains("ratelimitexceeded")
        || lower.contains("rate_limit_exceeded")
        || (lower.contains("quota") && lower.contains("403"))
}

fn drive_quota_message() -> String {
    "Google is limiting Drive backups that use the shared sign-in, so the folder could not be opened. Orbit waited and tried again. Try once more in a minute. https://rclone.org/drive/#making-your-own-client-id".into()
}

fn strip_secret(text: &str) -> String {
    let Some(start) = text.find('{') else {
        return text.to_string();
    };
    let Some(end) = text.rfind('}') else {
        return text.to_string();
    };
    if end < start {
        return text.to_string();
    }
    format!("{}{}", &text[..start], &text[end + 1..]).split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use super::{allowed_archive, clean_folder, copy_error, is_drive_quota, is_local_auth, is_missing_remote, is_shared_client_notice, location_from, may_open_sign_in, orbit_name, page, port_still_busy, rename_remote_text, restore_places, sign_in_failure, token_from, transfer_percent, useful_detail, CloudGame};

    #[test]
    fn a_cloud_path_stays_inside_the_cloud() {
        assert_eq!(clean_folder("").unwrap(), "Orbit");
        assert_eq!(clean_folder(" Games/Saves ").unwrap(), "Games/Saves");
        assert_eq!(clean_folder("Games\\Saves").unwrap(), "Games/Saves");
        assert!(clean_folder("../nope").is_err());
        assert!(clean_folder("C:/Windows").is_err());
        assert!(clean_folder("a/../b").is_err());
    }

    #[test]
    fn another_cloud_takes_the_place_of_this_one() {
        let text = "[orbit]\ntype = drive\n\n[orbit-next]\ntype = dropbox\n";
        let next = rename_remote_text(text, "orbit-next", "orbit");
        assert!(next.contains("[orbit]"));
        assert!(!next.contains("[orbit-next]"));
        assert!(next.contains("type = dropbox"));
        assert!(!next.contains("type = drive"));
    }

    #[test]
    fn a_blocked_port_is_not_described_as_a_redirect_setting() {
        let detail = "2026/10/16 22:31:52 NOTICE: Make sure your Redirect URL is set to \"http://localhost:53682/\" in your custom config.\nError: config failed to refresh token: failed to start auth webserver: listen tcp 127.0.0.1:53682: bind: An attempt was made to access a socket in a way forbidden by its access permissions.";
        let shown = sign_in_failure(detail);
        assert!(!shown.to_ascii_lowercase().contains("redirect url"));
        assert!(!shown.contains("localhost:53682"));
        assert!(shown.contains("port"));
    }

    #[test]
    fn another_cloud_gets_its_own_name() {
        assert_eq!(orbit_name("orbit").unwrap(), "orbit");
        assert_eq!(orbit_name("orbit-abc123").unwrap(), "orbit-abc123");
        assert!(orbit_name("mydrive").is_err());
        assert!(orbit_name("orbit-../x").is_err());
        assert!(orbit_name("orbit-").is_err());
    }

    #[test]
    fn a_server_has_no_web_page() {
        assert_eq!(page(Path::new("."), "orbit", false, "FTP"), None);
        assert_eq!(page(Path::new("."), "orbit", false, "Google Drive").as_deref(), Some("https://drive.google.com/"));
        assert_eq!(page(Path::new("."), "orbit", false, "Box").as_deref(), Some("https://app.box.com/"));
        assert_eq!(page(Path::new("."), "orbit", false, "MEGA").as_deref(), Some("https://mega.nz/fm"));
        assert_eq!(page(Path::new("."), "orbit", false, "Proton Drive").as_deref(), Some("https://drive.proton.me/"));
    }

    #[test]
    fn a_google_notice_is_not_the_failure() {
        let notice = b"2026/10/17 01:47:00 NOTICE: orbit-2dugru: This remote uses rclone's shared Google Drive client_id, which is being retired and will stop working during 2026. Create your own client_id\nERROR: directory not found\n";
        assert!(is_shared_client_notice("This remote uses rclone's shared Google Drive client_id"));
        assert_eq!(useful_detail(notice), "ERROR: directory not found");
        assert!(useful_detail(b"NOTICE: waiting\n").is_empty());
    }

    #[test]
    fn a_drive_quota_is_not_a_missing_folder() {
        let raw = b"2026/10/17 17:07:58 CRITICAL: Failed to create file system for destination \"orbit-2wsqt5:Orbit/Rockstar Games/Red Dead Redemption 2/\": couldn't find root directory ID: googleapi: Error 403: Quota exceeded for quota metric 'Queries' and limit 'Queries per minute'";
        assert!(is_drive_quota(b"", raw));
        let shown = copy_error(b"", raw);
        assert!(!shown.to_ascii_lowercase().contains("couldn't find"));
        assert!(!shown.contains("CRITICAL"));
        assert!(shown.contains("shared sign-in"));
        assert!(shown.contains("minute"));
        assert!(!is_drive_quota(b"", b"ERROR: directory not found"));
        assert!(!is_missing_remote(b"", raw));
        assert!(is_missing_remote(b"", b"ERROR: directory not found"));
    }

    #[test]
    fn a_transfer_line_is_progress_not_the_failure() {
        assert_eq!(
            transfer_percent("Transferred: 1 MiB / 8 MiB, 12%, 1 MiB/s, ETA 7s"),
            Some(12)
        );
        assert!(transfer_percent("ERROR: directory not found").is_none());
        assert!(transfer_percent("NOTICE: Transferred: 0 B / 0 B, -, 0 B/s, ETA -").is_none());
        let raw = b"NOTICE: Transferred: 1 MiB / 8 MiB, 12%, 1 MiB/s\nERROR: directory not found\n";
        let shown = useful_detail(raw);
        assert!(shown.contains("directory not found"));
        assert!(!shown.to_ascii_lowercase().contains("transferred"));
    }

    #[test]
    fn a_restore_looks_where_the_send_put_the_game() {
        let root = std::env::temp_dir().join(format!("orbit-restore-places-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let game = CloudGame {
            id: "red-dead".into(),
            title: "Red Dead Redemption 2".into(),
            publisher: Some("Rockstar Games".into()),
            dir: Some("C:/Users/A/Documents/Rockstar Games/Red Dead Redemption 2".into()),
        };
        let places = restore_places(&root, None, &game);
        assert_eq!(places.first().map(String::as_str), Some("Rockstar Games/Red Dead Redemption 2"));
        assert!(places.iter().any(|place| place == "Unknown/Red Dead Redemption 2"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_login_page_is_not_the_local_redirect() {
        assert!(is_local_auth("http://127.0.0.1:53682/auth?state=abc"));
        assert!(!is_local_auth("https://accounts.google.com/o/oauth2/auth?state=abc"));
        assert!(!is_local_auth(
            "https://accounts.google.com/o/oauth2/auth?redirect_uri=http://127.0.0.1:53682/&state=abc"
        ));
        assert_eq!(
            location_from("HTTP/1.1 307 Temporary Redirect\r\nLocation: https://accounts.google.com/o/oauth2/auth?state=abc\r\n").as_deref(),
            Some("https://accounts.google.com/o/oauth2/auth?state=abc"),
        );
        assert!(location_from("HTTP/1.1 200 OK\r\n").is_none());
    }

    #[test]
    fn the_login_is_not_opened_on_the_local_redirect() {
        assert!(!may_open_sign_in("http://127.0.0.1:53682/auth?state=abc"));
        assert!(!may_open_sign_in("http://localhost:53682/auth?state=abc"));
        assert!(may_open_sign_in("https://accounts.google.com/o/oauth2/auth?state=abc"));
        assert!(!may_open_sign_in(""));
    }

    #[test]
    fn a_finished_sign_in_is_not_another_sign_in() {
        assert!(port_still_busy("bind: address already in use"));
        assert!(port_still_busy("Only one usage of each socket address"));
        assert!(!port_still_busy("The sign-in did not finish."));
    }

    #[test]
    fn a_sign_in_is_the_json_rclone_prints() {
        let raw = "NOTICE: waiting\n{\"access_token\":\"abc\",\"token_type\":\"Bearer\"}\n";
        assert_eq!(
            token_from(raw).as_deref(),
            Some("{\"access_token\":\"abc\",\"token_type\":\"Bearer\"}")
        );
        assert!(token_from("no token").is_none());
    }

    #[test]
    fn only_the_official_builds_are_downloaded() {
        assert!(allowed_archive("rclone-current-linux-amd64.zip"));
        assert!(allowed_archive("rclone-current-windows-arm64.zip"));
        assert!(!allowed_archive("rclone-current-osx-amd64.zip"));
        assert!(!allowed_archive("rclone.zip"));
    }
}
