//! imobiliare.ro refuses crawlers on its search and listing pages, but
//! publishes sitemaps of its listings per county. That gives a link, a photo, the
//! type, place and rooms (from the address), and no price.

use crate::{
    cities::City,
    http::Http,
    model::{Kind, Link, Mode},
};
use anyhow::{Result, bail};

pub fn links(http: &Http, city: &City, mode: Mode) -> Result<Vec<Link>> {
    let deal = match mode {
        Mode::Rent => "rent",
        Mode::Sale => "sale",
    };
    let xml = http.page(&format!(
        "https://www.imobiliare.ro/sitemap-listings-all-for-{deal}-{}.xml",
        city.imobiliare
    ))?;
    if !xml.contains("<urlset") {
        bail!("imobiliare.ro did not return a sitemap");
    }
    let mut links: Vec<_> = xml
        .split("<url>")
        .skip(1)
        .filter_map(|e| parse(e, city, mode))
        .collect();
    links.sort_by(|a, b| b.updated.cmp(&a.updated));
    Ok(links)
}

fn parse(entry: &str, city: &City, mode: Mode) -> Option<Link> {
    let tag = |name: &str| {
        let (_, rest) = entry.split_once(&format!("<{name}>"))?;
        Some(html_escape::decode_html_entities(rest.split_once('<')?.0).into_owned())
    };
    let url = tag("loc")?;
    let (kind, rest) = url.rsplit('/').next()?.split_once(match mode {
        Mode::Rent => "-de-inchiriat-",
        Mode::Sale => "-de-vanzare-",
    })?;
    let kind = match kind {
        "apartament" | "penthouse" => Kind::Apartament,
        "garsoniera" => Kind::Garsoniera,
        "casa" | "casa-individuala" | "duplex" | "vila" => Kind::Casa,
        _ => return None,
    };
    let rest = if city.key == "bucuresti" {
        // This file only covers Bucharest, and its addresses skip the city.
        rest
    } else {
        rest.strip_prefix(city.key)?.strip_prefix('-')?
    };
    let rest = rest.replace("p-ta-", "piata-");

    let (mut place, mut rooms, mut usable_area) = (vec![], None, None);
    let words: Vec<_> = rest.split('-').collect();
    let mut in_place = true;
    for (i, w) in words.iter().enumerate() {
        let next = words.get(i + 1).copied().unwrap_or_default();
        if w.starts_with("mobilat") {
            in_place = false;
        } else if let Some(mp) = w.strip_suffix("mp").and_then(|n| n.parse().ok()) {
            (usable_area, in_place) = (Some(mp), false);
        } else if next.starts_with("camer") {
            (rooms, in_place) = (w.parse().ok(), false);
        } else if w.len() >= 6 && w.bytes().all(|b| b.is_ascii_digit()) {
            break; // listing id
        } else if in_place {
            place.push(capitalize(w));
        }
    }
    // "Sector 1 Aviatorilor" -> "Aviatorilor", unless the sector is all there is.
    if place.len() > 2 && place[0] == "Sector" {
        place.drain(..2);
    }
    if kind == Kind::Garsoniera {
        rooms = Some(1);
    }
    // A flat listed with one room is a studio.
    let kind = if kind == Kind::Apartament && rooms == Some(1) {
        Kind::Garsoniera
    } else {
        kind
    };
    Some(Link {
        title: match (kind, rooms) {
            (_, Some(n)) => kind.title(n),
            (Kind::Casa, None) => "Casă".into(),
            (_, None) => "Apartament".into(),
        },
        kind,
        city: city.name.into(),
        area: (!place.is_empty()).then(|| place.join(" ")),
        rooms,
        usable_area,
        photo: tag("image:loc"),
        updated: tag("lastmod").unwrap_or_default(),
        url,
    })
}

fn capitalize(w: &str) -> String {
    let mut c = w.chars();
    c.next()
        .map(|f| f.to_uppercase().chain(c).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cities::CITIES;

    fn link(slug: &str) -> Option<Link> {
        parse(
            &format!("<loc>https://www.imobiliare.ro/oferta/{slug}</loc><lastmod>x</lastmod>"),
            &CITIES[1],
            Mode::Rent,
        )
    }

    #[test]
    fn reads_sale_addresses() {
        let entry = "<loc>https://www.imobiliare.ro/oferta/duplex-de-vanzare-cluj-napoca-borhanci-mobilat-4-camere-275991037</loc>";
        let l = parse(entry, &CITIES[1], Mode::Sale).unwrap();
        assert_eq!(
            (l.area.as_deref(), l.rooms, l.kind),
            (Some("Borhanci"), Some(4), Kind::Casa)
        );
        assert!(parse(entry, &CITIES[1], Mode::Rent).is_none());
    }

    #[test]
    fn reads_bucharest_addresses() {
        let area = |slug: &str| {
            parse(
                &format!("<loc>https://www.imobiliare.ro/oferta/{slug}</loc>"),
                &CITIES[0],
                Mode::Rent,
            )
            .unwrap()
            .area
            .unwrap()
        };
        assert_eq!(
            area("apartament-de-inchiriat-sector-1-aviatorilor-mobilat-4-camere-275330394"),
            "Aviatorilor"
        );
        assert_eq!(
            area("apartament-de-inchiriat-sector-1-1-mai-2-camere-275330394"),
            "1 Mai"
        );
        assert_eq!(
            area("casa-individuala-de-inchiriat-sector-2-5-camere-275330394"),
            "Sector 2"
        );
    }

    #[test]
    fn reads_addresses() {
        let l = link("apartament-de-inchiriat-cluj-napoca-buna-ziua-mobilat-2-camere-276274200")
            .unwrap();
        assert_eq!(
            (l.area.as_deref(), l.rooms, l.kind),
            (Some("Buna Ziua"), Some(2), Kind::Apartament)
        );
        let l = link("garsoniera-de-inchiriat-cluj-napoca-zorilor-45mp-276224535").unwrap();
        assert_eq!(
            (l.area.as_deref(), l.rooms, l.usable_area),
            (Some("Zorilor"), Some(1), Some(45))
        );
        assert!(link("apartament-de-inchiriat-floresti-mobilat-2-camere-275898149").is_none());
        assert!(link("birou-de-inchiriat-cluj-napoca-central-275898149").is_none());
    }
}
