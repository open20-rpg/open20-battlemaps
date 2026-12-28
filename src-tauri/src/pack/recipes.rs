//! JSON files packs carry (Dungeondraft ignores them): room recipes in
//! `data/recipes/`, that the Rooms tool lays furnished rooms out from, and
//! kinds of maps in `data/maps/`, that the generator makes maps from.
//!
//! The frontend reads them (`features/rooms`, `features/generator`); this
//! only finds them, and measures the sprites they place.

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use image::RgbaImage;
use serde::Serialize;
use tauri::AppHandle;

use super::library::{locate, split_asset_id};
use super::registry::{pack_dir, read_registry};

pub(crate) const RECIPES_DIR: &str = "data/recipes";
pub(crate) const MAPS_DIR: &str = "data/maps";

/// Alpha under which a pixel doesn't count as part of what's drawn: sprites
/// have soft edges and glows that shouldn't take up floor.
const SOLID_ALPHA: u8 = 96;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataFile {
    pack_id: String,
    /// File name without extension.
    name: String,
    json: String,
    /// Absolute path of its preview picture (same name, `.webp`).
    preview: Option<String>,
}

/// A sprite's size and the box of what's drawn in it, in pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Measure {
    width: u32,
    height: u32,
    x: u32,
    y: u32,
    w: u32,
    h: u32,
}

fn files_in(dir: &Path, folder: &str, pack_id: &str) -> Vec<DataFile> {
    let Ok(entries) = fs::read_dir(dir.join(folder)) else {
        return Vec::new();
    };
    let mut out: Vec<DataFile> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("json"))
        })
        .filter_map(|p| {
            let preview = p.with_extension("webp");
            Some(DataFile {
                pack_id: pack_id.to_string(),
                name: p.file_stem()?.to_string_lossy().into_owned(),
                json: fs::read_to_string(&p).ok()?,
                preview: preview
                    .is_file()
                    .then(|| preview.to_string_lossy().into_owned()),
            })
        })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

/// The files in `folder` of every enabled pack.
pub(crate) fn list(app: &AppHandle, folder: &str) -> Vec<DataFile> {
    let mut ids: Vec<String> = read_registry(app)
        .into_iter()
        .filter(|(_, reg)| reg.enabled)
        .map(|(id, _)| id)
        .collect();
    ids.sort();
    ids.iter()
        .filter_map(|id| Some(files_in(&pack_dir(app, id).ok()?, folder, id)))
        .flatten()
        .collect()
}

fn measure_image(img: &RgbaImage) -> Measure {
    let (width, height) = img.dimensions();
    let (mut x0, mut y0, mut x1, mut y1) = (width, height, 0, 0);
    for (x, y, p) in img.enumerate_pixels() {
        if p.0[3] >= SOLID_ALPHA {
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x + 1);
            y1 = y1.max(y + 1);
        }
    }
    // Nothing solid in it (a faint glow): its whole picture.
    let (x, y, w, h) = if x1 > x0 {
        (x0, y0, x1 - x0, y1 - y0)
    } else {
        (0, 0, width, height)
    };
    Measure {
        width,
        height,
        x,
        y,
        w,
        h,
    }
}

fn measure_one(app: &AppHandle, id: &str) -> Option<Measure> {
    let (pack_id, rel) = split_asset_id(id)?;
    let dir = pack_dir(app, pack_id).ok()?;
    let path = dir.join(locate(&dir, rel)?);
    if !path.starts_with(&dir) {
        return None;
    }
    Some(measure_image(&image::open(path).ok()?.to_rgba8()))
}

/// Measure sprites by asset id (None: missing or unreadable), decoding
/// several at once: a recipe can use dozens.
pub(crate) fn measure(app: &AppHandle, ids: &[String]) -> Vec<Option<Measure>> {
    let workers = std::thread::available_parallelism()
        .map_or(4, |n| n.get())
        .min(8);
    let next = AtomicUsize::new(0);
    let out = Mutex::new(vec![None; ids.len()]);
    std::thread::scope(|scope| {
        for _ in 0..workers.min(ids.len()) {
            scope.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(id) = ids.get(i) else { break };
                let measured = measure_one(app, id);
                out.lock().unwrap()[i] = measured;
            });
        }
    });
    out.into_inner().unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn measures_what_is_drawn_ignoring_soft_edges() {
        let mut img = RgbaImage::new(10, 8);
        img.put_pixel(0, 0, Rgba([0, 0, 0, 40]));
        for x in 3..7 {
            img.put_pixel(x, 2, Rgba([0, 0, 0, 255]));
            img.put_pixel(x, 5, Rgba([0, 0, 0, 255]));
        }
        let m = measure_image(&img);
        assert_eq!((m.width, m.height), (10, 8));
        assert_eq!((m.x, m.y, m.w, m.h), (3, 2, 4, 4));
    }

    #[test]
    fn an_all_faint_sprite_measures_whole() {
        let m = measure_image(&RgbaImage::new(4, 3));
        assert_eq!((m.x, m.y, m.w, m.h), (0, 0, 4, 3));
    }

    #[test]
    fn lists_recipes_with_their_previews() {
        let dir = std::env::temp_dir().join(format!("battle-maps-recipes-{}", std::process::id()));
        let recipes = dir.join(RECIPES_DIR);
        fs::create_dir_all(&recipes).unwrap();
        fs::write(recipes.join("tavern.json"), "{}").unwrap();
        fs::write(recipes.join("tavern.webp"), b"x").unwrap();
        fs::write(recipes.join("camp.json"), "{}").unwrap();
        let found = files_in(&dir, RECIPES_DIR, "pk");
        fs::remove_dir_all(&dir).unwrap();
        let names: Vec<_> = found.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, ["camp", "tavern"]);
        assert!(found[0].preview.is_none());
        assert!(found[1].preview.is_some());
        assert!(files_in(&dir, RECIPES_DIR, "pk").is_empty());
    }
}
