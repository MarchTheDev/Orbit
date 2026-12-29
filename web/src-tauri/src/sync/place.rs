//! Where the PCs meet: a folder something else keeps in step, or a cloud that
//! Orbit already sends backups to.

use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::FOLDER;
use crate::cloud;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Place {
    Folder {
        path: PathBuf,
    },
    Cloud {
        remote: String,
        #[serde(default)]
        own: bool,
        /// The folder on that cloud everything of Orbit's is in.
        #[serde(default)]
        folder: String,
    },
}

impl Place {
    /// The folder on this PC. For a cloud that is a copy of what is up there.
    pub fn folder(&self, data: &Path) -> PathBuf {
        match self {
            Place::Folder { path } => path.clone(),
            Place::Cloud { .. } => data.join("sync-cloud"),
        }
    }

    pub fn fetch(&self, data: &Path) -> Result<(), String> {
        let Place::Cloud { remote, own, .. } = self else { return Ok(()) };
        let local = self.folder(data).join(FOLDER);
        std::fs::create_dir_all(&local).map_err(|e| format!("{}: {e}", local.display()))?;
        cloud::mirror(data, remote, *own, &self.above(Path::new("")), &local, false).map(|_| ())
    }

    /// Send one of this PC's own files or folders. No other PC writes there, so making
    /// it the same as here cannot undo anybody's work.
    pub fn send(&self, data: &Path, name: &Path) -> Result<(), String> {
        let Place::Cloud { remote, own, .. } = self else { return Ok(()) };
        cloud::mirror(data, remote, *own, &self.above(name), &self.folder(data).join(FOLDER).join(name), true).map(|_| ())
    }

    pub fn remove_file(&self, data: &Path, name: &Path) -> Result<(), String> {
        let Place::Cloud { remote, own, .. } = self else { return Ok(()) };
        cloud::remove_file(data, remote, *own, &self.above(name))
    }

    /// A path in the shared folder, as the cloud writes it.
    fn above(&self, name: &Path) -> String {
        let folder = match self {
            Place::Cloud { folder, .. } if !folder.trim().is_empty() => folder.trim().trim_matches('/'),
            _ => "Orbit",
        };
        let name = name.to_string_lossy().replace('\\', "/");
        format!("{folder}/{FOLDER}/{name}").trim_end_matches('/').to_string()
    }
}
