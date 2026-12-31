//! The game's listing files. The crawler replaces its own listings and keeps those added by hand.

use crate::{model::Home, storia, text, twin};
use anyhow::{Context, Result};
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashSet, fs, path::Path};

/// Downloaded photos, in the site's public folder.
pub const PHOTOS: &str = "img/homes";

/// The crawler's listings are the ones on the sites it reads.
fn is_crawled(row: &Value) -> bool {
    let url = row["url"].as_str().unwrap_or_default();
    ["https://www.storia.ro/", "https://www.olx.ro/"]
        .iter()
        .any(|site| url.starts_with(site))
}

/// The listings in a file: those to keep, and those to replace, which are the crawler's own
/// from an earlier run unless `keep_all`.
pub fn read(file: &Path, keep_all: bool) -> Result<(Vec<Value>, Vec<Value>)> {
    let text = fs::read_to_string(file).with_context(|| {
        format!(
            "reading {}; run this from the root of the repository",
            file.display()
        )
    })?;
    let rows: Vec<Value> =
        serde_json::from_str(&text).with_context(|| format!("reading {}", file.display()))?;
    Ok(rows
        .into_iter()
        .partition(|row| keep_all || !is_crawled(row)))
}

/// What `Found` recognises a listing by, for one that is already in the file.
pub fn keys(row: &Value) -> Vec<String> {
    let number = |field: &str| row[field].as_f64().map(|n| n.round() as u32);
    let mut keys = vec![];
    if let Some(url) = row["url"].as_str() {
        keys.push(storia::storia_id(url).unwrap_or_else(|| url.into()));
    }
    if let (Some(city), Some(price), Some(area), Some(rooms)) = (
        row["city"].as_str(),
        number("price"),
        number("usableArea"),
        number("rooms"),
    ) {
        keys.push(twin(&text::slug(city), price, area, rooms));
    }
    keys
}

pub fn write<T: Serialize>(file: &Path, kept: &[Value], new: &[T]) -> Result<()> {
    let mut rows = kept.to_vec();
    for item in new {
        rows.push(serde_json::to_value(item)?);
    }
    fs::write(file, serde_json::to_string_pretty(&rows)? + "\n")
        .with_context(|| format!("writing {}", file.display()))
}

/// Deletes the photos downloaded for listings that are no longer there.
pub fn remove_unused_photos(public: &Path, replaced: &[Value], homes: &[Home]) {
    let used: HashSet<&str> = homes
        .iter()
        .flat_map(|h| &h.photos)
        .map(String::as_str)
        .collect();
    let old = replaced
        .iter()
        .flat_map(|row| row["photos"].as_array().into_iter().flatten())
        .filter_map(Value::as_str);
    for photo in old.filter(|p| !used.contains(p)) {
        let name = photo.strip_prefix(PHOTOS).and_then(|n| n.strip_prefix('/'));
        if let Some(name) = name.filter(|n| !n.contains('/')) {
            let _ = fs::remove_file(public.join(PHOTOS).join(name));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn replaces_only_its_own_listings() {
        let file = std::env::temp_dir().join(format!("crawler-store-{}.json", std::process::id()));
        let by_hand =
            json!({"id": "mine", "url": "https://www.imobiliare.ro/oferta/1", "city": "Iași"});
        let crawled = json!({"id": "old", "url": "https://www.olx.ro/d/oferta/x.html"});
        let unsourced = json!({"id": "friend"});
        fs::write(&file, json!([by_hand, crawled, unsourced]).to_string()).unwrap();
        let (kept, replaced) = read(&file, true).unwrap();
        assert_eq!((kept.len(), replaced.len()), (3, 0));
        let (kept, replaced) = read(&file, false).unwrap();
        assert_eq!(kept, [by_hand.clone(), unsourced.clone()]);
        assert_eq!(replaced, [crawled]);
        write(&file, &kept, &[json!({"id": "new"})]).unwrap();
        let rows: Vec<Value> = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
        fs::remove_file(&file).unwrap();
        assert_eq!(rows, [by_hand, unsourced, json!({"id": "new"})]);
    }

    #[test]
    fn recognises_a_home_already_there() {
        let row = json!({"city": "Cluj-Napoca", "price": 450, "usableArea": 54.0, "rooms": 2,
            "url": "https://www.storia.ro/ro/oferta/a-b-IDJBov"});
        assert_eq!(keys(&row), ["JBov", &twin("cluj-napoca", 450, 54, 2)]);
        let row = json!({"id": "x", "url": "https://www.olx.ro/d/oferta/x.html"});
        assert_eq!(keys(&row), ["https://www.olx.ro/d/oferta/x.html"]);
    }

    #[test]
    fn leaves_out_what_the_game_does_not_know() {
        let home = Home {
            id: "a".into(),
            ad_title: "Vând".into(),
            year_range: Some("după 2000".into()),
            ..Default::default()
        };
        let row = serde_json::to_value(home).unwrap();
        assert_eq!(row["yearRange"], "după 2000");
        for field in ["adTitle", "type", "kind", "area", "year"] {
            assert!(row.get(field).is_none(), "{field}");
        }
    }
}
