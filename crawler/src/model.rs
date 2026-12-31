use clap::ValueEnum;
use serde::Serialize;
use std::ops::RangeInclusive;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, ValueEnum, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// Flat in an apartment block, 2+ rooms
    Apartament,
    /// Studio, 1 room
    Garsoniera,
    /// House, villa or duplex
    Casa,
}

impl Kind {
    pub fn title(self, rooms: u32) -> String {
        match (self, rooms) {
            (Kind::Garsoniera, _) => "Garsonieră".into(),
            (Kind::Apartament, n) => format!("Apartament cu {n} camere"),
            (Kind::Casa, 1) => "Casă cu o cameră".into(),
            (Kind::Casa, n) => format!("Casă cu {n} camere"),
        }
    }
}

/// What the crawler looks for. Everything that differs between the two is here
/// or matches on this.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub enum Mode {
    /// Homes to rent; prices are EUR per month
    Rent,
    /// Homes for sale; prices are the total in EUR
    Sale,
}

impl Mode {
    pub fn name(self) -> &'static str {
        match self {
            Mode::Rent => "rent",
            Mode::Sale => "sale",
        }
    }

    /// Prices outside this range are typing errors or another kind of offer.
    pub fn plausible_price(self) -> RangeInclusive<u32> {
        match self {
            Mode::Rent => 80..=20_000,
            Mode::Sale => 10_000..=10_000_000,
        }
    }

    pub fn plausible_price_per_m2(self) -> RangeInclusive<u32> {
        match self {
            Mode::Rent => 2..=40,
            Mode::Sale => 300..=12_000,
        }
    }

    pub fn homes_file(self) -> &'static str {
        match self {
            Mode::Rent => "homes-rent.json",
            Mode::Sale => "homes.json",
        }
    }

    pub fn links_file(self) -> &'static str {
        match self {
            Mode::Rent => "imobiliare-links-rent.json",
            Mode::Sale => "imobiliare-links-sale.json",
        }
    }

    /// Where the price comes from, as the game shows it to players.
    pub fn price_source(self, site: &str) -> String {
        match self {
            Mode::Rent => format!("{site}, chiria cerută în anunț"),
            Mode::Sale => format!("{site}, prețul cerut în anunț"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, ValueEnum)]
pub enum Source {
    Storia,
    Olx,
    /// Links only: the site does not let crawlers open its listing pages
    Imobiliare,
}

/// One property, in the format of the game's `homes.json` and `homes-rent.json`: the names here must
/// match `HomeRow` in `api/game/src/catalog.rs`, which refuses unknown fields.
/// A field the listing does not state is left out; nothing is guessed.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Home {
    pub id: String,
    pub title: String,
    pub city: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub area: Option<String>,
    /// EUR: per month for rent, in total for sale
    pub price: u32,
    pub usable_area: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub built_area: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub land_area: Option<u32>,
    pub rooms: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub baths: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub floor: Option<String>,
    /// The storeys of a house; a flat has `floor` instead
    #[serde(skip_serializing_if = "Option::is_none")]
    pub levels: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u32>,
    /// OLX only gives a period, e.g. "1977 – 1990"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year_range: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layout: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub furnishing: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heating: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub balcony: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parking: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub energy: Option<String>,
    pub description: String,
    pub photos: Vec<String>,
    pub source: String,
    pub url: String,

    #[serde(skip)]
    pub kind: Option<Kind>,
    /// The ad's own title, to read facts from
    #[serde(skip)]
    pub ad_title: String,
    /// Storia id of this listing, or of the one an OLX ad was copied from
    #[serde(skip)]
    pub storia_id: Option<String>,
    /// The amount as advertised, before conversion, to mask it in the text
    #[serde(skip)]
    pub advertised_price: u32,
}

/// An imobiliare.ro listing, as far as its public sitemap describes it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub title: String,
    #[serde(rename = "type")]
    pub kind: Kind,
    pub city: String,
    pub area: Option<String>,
    pub rooms: Option<u32>,
    pub usable_area: Option<u32>,
    pub photo: Option<String>,
    pub updated: String,
    pub url: String,
}
