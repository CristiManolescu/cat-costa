use crate::{
    Args,
    cities::City,
    http::Http,
    model::{Home, Kind, Mode},
    storia, text,
};
use anyhow::{Context, Result};
use serde_json::Value;

/// OLX puts whole ads in the results page, so no listing has to be opened.
/// Returns homes with their price still in the advertised currency.
pub fn search(
    http: &Http,
    city: &City,
    kind: Kind,
    page: u32,
    mode: Mode,
    args: &Args,
) -> Result<Vec<(Home, f64, String)>> {
    let deal = match mode {
        Mode::Rent => "de-inchiriat",
        Mode::Sale => "de-vanzare",
    };
    let path = match kind {
        Kind::Apartament => format!("apartamente-garsoniere-{deal}"),
        Kind::Garsoniera => format!("apartamente-garsoniere-{deal}/1-camera"),
        Kind::Casa => format!("case-{deal}"),
    };
    let mut url = format!(
        "https://www.olx.ro/imobiliare/{path}/{}/?currency=EUR&page={page}",
        city.olx
    );
    if let Some(p) = args.min_price {
        url += &format!("&search%5Bfilter_float_price:from%5D={p}");
    }
    if let Some(p) = args.max_price {
        url += &format!("&search%5Bfilter_float_price:to%5D={p}");
    }
    let state = page_state(&http.page(&url)?)?;
    let ads = state
        .pointer("/listing/listing/ads")
        .and_then(Value::as_array)
        .context("OLX results have no list of ads")?;

    let mut homes: Vec<_> = ads
        .iter()
        .filter_map(|ad| parse(ad, city, kind, mode))
        .collect();
    // Most ads are copies from Storia. Those posted only on OLX go first.
    homes.sort_by_key(|(h, ..)| h.storia_id.is_some());
    Ok(homes)
}

fn parse(ad: &Value, city: &City, kind: Kind, mode: Mode) -> Option<(Home, f64, String)> {
    let param = |k: &str| {
        ad["params"].as_array()?.iter().find(|p| p["key"] == k)?["value"]
            .as_str()
            .map(str::to_string)
    };
    if text::slug(ad.pointer("/location/cityName")?.as_str()?) != city.key {
        return None;
    }
    let ad_title = ad["title"].as_str()?.trim().to_string();
    if text::is_unsuitable(&ad_title, mode) {
        return None;
    }
    let description = text::html_to_text(ad["description"].as_str()?);
    let rooms = match ad.pointer("/category/id").and_then(Value::as_u64) {
        // Flats to rent | for sale
        Some(1155 | 1163) => 1,
        Some(1157 | 1165) => 2,
        Some(1159 | 1167) => 3,
        // "4 or more", or a house: only the text has the exact number.
        _ => {
            let listed = param("rooms");
            match listed.as_deref() {
                Some("1 camera") => 1,
                Some("2 camere") => 2,
                Some("3 camere") => 3,
                _ => text::rooms(&ad_title)
                    .or_else(|| text::rooms(&description))
                    .filter(|n| *n >= 4)?,
            }
        }
    };
    if (kind == Kind::Apartament && rooms < 2) || (kind == Kind::Garsoniera && rooms != 1) {
        return None;
    }
    // Filed under the wrong number of rooms: no telling which one is right.
    if text::rooms(&ad_title).is_some_and(|n| n != rooms) {
        return None;
    }
    let price = ad.pointer("/price/regularPrice")?;
    let area = |k: &str| {
        param(k)?
            .replace(',', ".")
            .split_whitespace()
            .next()?
            .parse::<f64>()
            .ok()
            .map(|a| a.round() as u32)
    };

    Some((
        Home {
            id: ad["id"].to_string(),
            title: kind.title(rooms),
            city: city.name.into(),
            area: ad
                .pointer("/location/districtName")
                .and_then(Value::as_str)
                .map(Into::into),
            usable_area: area("m")?,
            rooms,
            floor: param("floor").map(|f| match f.as_str() {
                "10 si peste" => "10 sau peste".into(),
                "Mansarda" => "mansardă".into(),
                _ => f.to_lowercase(),
            }),
            year_range: param("constructie").map(|y| {
                y.to_lowercase()
                    .replace("dupa", "după")
                    .replace("inainte", "înainte")
            }),
            layout: param("compartimentare").map(|l| l.to_lowercase()),
            furnishing: match param("mobilata").as_deref() {
                Some("Complet") => Some("mobilat și utilat".into()),
                Some("Partial") => Some("parțial mobilat".into()),
                Some(s) if s.starts_with("Nemobilata") => Some("nemobilat".into()),
                _ => None,
            },
            heating: match param("tip_incalzire").as_deref() {
                Some("centrala pe gaz") => Some("centrală pe gaz".into()),
                Some("centrala electrica") => Some("centrală electrică".into()),
                Some("central") => Some("termoficare".into()),
                _ => None,
            },
            description,
            photos: ad["photos"]
                .as_array()?
                .iter()
                .filter_map(|p| p.as_str().map(Into::into))
                .collect(),
            source: mode.price_source("olx.ro"),
            url: ad["url"].as_str()?.into(),
            kind: Some(kind),
            ad_title,
            land_area: area("suprafata_teren").filter(|_| kind == Kind::Casa),
            storia_id: ad["externalUrl"].as_str().and_then(storia::storia_id),
            ..Default::default()
        },
        price["value"].as_f64()?,
        price["currencyCode"].as_str()?.to_string(),
    ))
}

/// The page holds its data as JSON inside a JavaScript string.
fn page_state(html: &str) -> Result<Value> {
    let rest = html
        .split_once("window.__PRERENDERED_STATE__")
        .context("OLX page has no embedded data")?
        .1;
    let literal = &rest[rest.find('"').context("OLX page is cut short")?..];
    let json: String = serde_json::Deserializer::from_str(literal)
        .into_iter()
        .next()
        .context("OLX page is cut short")??;
    Ok(serde_json::from_str(&json)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_embedded_state() {
        let v =
            page_state(r#"<script>window.__PRERENDERED_STATE__= "{\"a\":\"x \\\"y\\\"\"}"; other"#)
                .unwrap();
        assert_eq!(v["a"], "x \"y\"");
    }
}
