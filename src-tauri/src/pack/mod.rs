//! Reading, installing and querying asset packs (`.dungeondraft_pack`).
//!
//! Packs can be several GB, so file data is always streamed through a fixed
//! buffer — the whole archive is never held in memory. Only the small index
//! and individual small assets (manifest, thumbnails) are ever fully read.
//!
//! Module layout:
//! - [`format`]: low-level GDPC / `.dungeondraft_pack` binary reading.
//! - [`registry`]: persistent registry of installed packs & on-disk layout.
//! - [`install`]: streaming extraction with progress events.
//! - [`library`]: asset-browser search over installed packs.
//! - [`recipes`]: furnished rooms' recipes, kinds of maps, and measuring their sprites.
//! - [`recolor`]: `recolor://` protocol and colorable-asset support.
//! - [`tags`]: pack tag groups (Library "Tags" tab).
//! - [`userpack`]: packs created in the app (import, edit, export).
//! - [`optimize`]: image adjustments and encoding for imported assets.
//! - [`compress`]: recompressing a pack's images in place to save space.
//! - [`commands`]: the thin `#[tauri::command]` facade.

mod assetdefs;
mod commands;
mod compress;
mod format;
mod install;
mod library;
mod optimize;
mod recipes;
mod recolor;
mod registry;
mod tags;
mod thumbs;
mod translations;
mod userpack;

pub use commands::*;
pub(crate) use compress::clear_temp as clear_optimize_temp;
pub use library::LibraryState;
pub use recolor::recolor_protocol;
pub(crate) use tags::prewarm as prewarm_tags;
pub(crate) use userpack::clear_previews;

use std::io;
use std::path::Path;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[derive(Debug, thiserror::Error)]
pub enum PackError {
    #[error("io error: {0}")]
    Io(#[from] io::Error),
    #[error("not a valid dungeondraft pack (bad magic)")]
    BadMagic,
    #[error("pack has no manifest (pack.json)")]
    NoManifest,
    #[error("could not parse manifest: {0}")]
    Manifest(String),
    #[error("pack '{0}' is not installed")]
    NotInstalled(String),
    #[error("path escapes pack directory")]
    UnsafePath,
    #[error("{0}")]
    Other(String),
}

// Tauri commands need the error serializable.
impl serde::Serialize for PackError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl From<serde_json::Error> for PackError {
    fn from(e: serde_json::Error) -> Self {
        PackError::Other(e.to_string())
    }
}

pub(crate) type Result<T> = std::result::Result<T, PackError>;

/// Map a file extension to the MIME type used when serving images.
pub(crate) fn mime_for(path: &Path) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("svg") => "image/svg+xml",
        _ => "application/octet-stream",
    }
    .to_string()
}

/// Each installed pack's size on disk as cached at install (registry.json),
/// by id: what Settings › Storage shows without walking every pack's files.
pub(crate) fn cached_pack_sizes(app: &tauri::AppHandle) -> std::collections::HashMap<String, u64> {
    registry::read_registry(app)
        .into_iter()
        .filter_map(|(id, reg)| reg.size_bytes.map(|size| (id, size)))
        .collect()
}
