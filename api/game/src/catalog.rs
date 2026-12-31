//! The products and properties, with their prices. They are built into the server from `api/data`
//! and never sent to a screen before the reveal.

use crate::protocol::{Category, Deal, HomeDetails, HomeReveal, PhotoCheck};
use crate::scoring::{from_cents, to_cents};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};

const SUPERMARKET: &str = include_str!("../../data/supermarket.json");
const FAST_FOOD: &str = include_str!("../../data/fast-food.json");
const HOMES: &str = include_str!("../../data/homes.json");
const HOMES_RENT: &str = include_str!("../../data/homes-rent.json");
const HOMES_EXAMPLE: &str = include_str!("../../data/homes-example.json");
const SOURCES: &str = include_str!("../../data/sources.json");

const MAX_PHOTOS: usize = 20;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProductRow {
    id: String,
    name: String,
    size: String,
    store: String,
    price: f64,
    source: String,
    photo: Option<String>,
}

/// The fields are explained in `api/data/README.md`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct HomeRow {
    id: String,
    title: String,
    city: String,
    area: Option<String>,
    price: f64,
    photos: Vec<String>,
    usable_area: Option<f64>,
    built_area: Option<f64>,
    land_area: Option<f64>,
    rooms: Option<u32>,
    baths: Option<u32>,
    floor: Option<String>,
    levels: Option<String>,
    year: Option<u32>,
    year_range: Option<String>,
    layout: Option<String>,
    furnishing: Option<String>,
    heating: Option<String>,
    balcony: Option<String>,
    parking: Option<String>,
    energy: Option<String>,
    description: Option<String>,
    source: Option<String>,
    url: Option<String>,
}

pub struct Product {
    pub id: String,
    pub name: String,
    pub size: String,
    pub store: String,
    pub cents: i64,
    pub photo: String,
    pub source: String,
    pub category: Category,
    /// for a property; everything else is to buy
    pub deal: Deal,
    pub home: Option<(HomeDetails, HomeReveal)>,
}

pub struct Catalog {
    pub products: Vec<Product>,
    /// the homes for sale are made up; homes to rent have no examples
    pub example_homes: bool,
    by_id: HashMap<String, usize>,
}

impl Catalog {
    /// Reads the files built into the server. An error means a mistake in `api/data`; the tests catch it.
    pub fn load() -> Result<Self, String> {
        Self::parse(
            SUPERMARKET,
            FAST_FOOD,
            HOMES,
            HOMES_EXAMPLE,
            HOMES_RENT,
            SOURCES,
        )
    }

    pub(crate) fn parse(
        market: &str,
        fast: &str,
        homes: &str,
        example: &str,
        rent: &str,
        sources: &str,
    ) -> Result<Self, String> {
        let sources: HashMap<String, String> =
            serde_json::from_str(sources).map_err(|e| format!("sources.json: {e}"))?;
        let mut products = Vec::new();
        for (file, text, category) in [
            ("supermarket.json", market, Category::Super),
            ("fast-food.json", fast, Category::Fast),
        ] {
            let rows: Vec<ProductRow> =
                serde_json::from_str(text).map_err(|e| format!("{file}: {e}"))?;
            for r in rows {
                let source = sources
                    .get(&r.source)
                    .ok_or_else(|| format!("{file}: {} has an unknown source", r.id))?;
                products.push(Product {
                    photo: r.photo.unwrap_or_else(|| format!("img/{}.jpg", r.id)),
                    id: r.id,
                    name: r.name,
                    size: r.size,
                    store: r.store,
                    cents: to_cents(r.price),
                    source: source.clone(),
                    category,
                    deal: Deal::Buy,
                    home: None,
                });
            }
        }
        // the examples are used only while there is no real listing
        let mut rows: Vec<HomeRow> =
            serde_json::from_str(homes).map_err(|e| format!("homes.json: {e}"))?;
        let example_homes = rows.is_empty();
        if example_homes {
            rows = serde_json::from_str(example).map_err(|e| format!("homes-example.json: {e}"))?;
        }
        let rentals: Vec<HomeRow> =
            serde_json::from_str(rent).map_err(|e| format!("homes-rent.json: {e}"))?;
        // the same id in both files is found below, with the other ids
        if let Some(r) =
            (rentals.iter()).find(|r| r.url.is_some() && rows.iter().any(|sale| sale.url == r.url))
        {
            return Err(format!("{} is both for sale and to rent", r.id));
        }
        products.extend((rows.into_iter()).map(|r| home(r, Deal::Buy, example_homes)));
        products.extend(rentals.into_iter().map(|r| home(r, Deal::Rent, false)));

        let mut by_id = HashMap::new();
        for (i, p) in products.iter().enumerate() {
            if p.cents <= 0 {
                return Err(format!("{} has no price", p.id));
            }
            if by_id.insert(p.id.clone(), i).is_some() {
                return Err(format!("{} is there twice", p.id));
            }
        }
        Ok(Self {
            products,
            example_homes,
            by_id,
        })
    }

    pub fn get(&self, id: &str) -> Option<&Product> {
        self.by_id.get(id).map(|&i| &self.products[i])
    }

    pub fn category(&self, category: Category) -> impl Iterator<Item = &Product> {
        self.products.iter().filter(move |p| p.category == category)
    }

    pub fn homes(&self, deal: Deal) -> impl Iterator<Item = &Product> {
        self.category(Category::Home)
            .filter(move |p| p.deal == deal)
    }

    /// The fast-food chains, in the order they are listed.
    pub fn chains(&self) -> Vec<String> {
        let mut seen = HashSet::new();
        self.category(Category::Fast)
            .filter(|p| seen.insert(&p.store))
            .map(|p| p.store.clone())
            .collect()
    }

    /// Every photo, for the check page. No prices.
    pub fn photos(&self) -> Vec<PhotoCheck> {
        self.products
            .iter()
            .flat_map(|p| match &p.home {
                Some((details, _)) => (details.photos.iter().enumerate())
                    .map(|(i, photo)| PhotoCheck {
                        id: format!("{} ({})", p.id, i + 1),
                        photo: photo.clone(),
                    })
                    .collect(),
                None => vec![PhotoCheck {
                    id: p.id.clone(),
                    photo: p.photo.clone(),
                }],
            })
            .collect()
    }
}

fn home(r: HomeRow, deal: Deal, example: bool) -> Product {
    let area = |v: Option<f64>| v.map(|v| format!("{} m²", ro_number(v)));
    let number = |v: Option<u32>| v.map(|v| v.to_string());
    let facts = [
        ("Suprafață utilă", area(r.usable_area)),
        ("Camere", number(r.rooms)),
        ("Etaj", r.floor),
        ("Regim de înălțime", r.levels),
        ("An construcție", number(r.year).or(r.year_range)),
        ("Teren", area(r.land_area)),
        ("Suprafață construită", area(r.built_area)),
        ("Băi", number(r.baths)),
        ("Compartimentare", r.layout),
        ("Mobilare", r.furnishing),
        ("Încălzire", r.heating),
        ("Balcon / terasă", r.balcony),
        ("Parcare", r.parking),
        ("Clasă energetică", r.energy),
    ];
    let cents = to_cents(r.price);
    let source = if example {
        "exemplu, preț inventat".to_owned()
    } else {
        r.source.unwrap_or_else(|| "anunț imobiliar".to_owned())
    };
    let photos: Vec<String> = r.photos.into_iter().take(MAX_PHOTOS).collect();
    Product {
        id: r.id,
        name: r.title,
        size: match r.area {
            Some(area) => format!("{}, {area}", r.city),
            None => r.city.clone(),
        },
        store: r.city,
        cents,
        photo: photos.first().cloned().unwrap_or_default(),
        source,
        category: Category::Home,
        deal,
        home: Some((
            HomeDetails {
                photos,
                facts: facts
                    .into_iter()
                    .filter_map(|(k, v)| v.map(|v| (k.to_owned(), v)))
                    .collect(),
                description: r.description.unwrap_or_default(),
                example,
            },
            HomeReveal {
                price_per_meter: (r.usable_area)
                    .map_or(0, |a| (from_cents(cents) / a).round() as u32),
                url: r.url,
            },
        )),
    }
}

/// 1234.5 -> "1.234,5"
fn ro_number(v: f64) -> String {
    let text = v.to_string();
    let (whole, decimals) = text.split_once('.').unwrap_or((&text, ""));
    let mut out = String::new();
    for (i, c) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i).is_multiple_of(3) {
            out.push('.');
        }
        out.push(c);
    }
    if !decimals.is_empty() {
        out = format!("{out},{decimals}");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn data_is_valid() {
        let c = Catalog::load().unwrap();
        assert!(c.category(Category::Home).count() > 0);
        for p in &c.products {
            assert!(!p.name.is_empty() && !p.photo.is_empty(), "{}", p.id);
            if let Some((details, reveal)) = &p.home {
                assert!(details.photos.len() <= MAX_PHOTOS);
                assert!(reveal.url.iter().all(|u| u.starts_with("https://")));
            }
        }
    }

    /// The rule from CLAUDE.md.
    #[test]
    fn supermarkets_have_equal_numbers() {
        let c = Catalog::load().unwrap();
        let mut count: HashMap<&str, usize> = HashMap::new();
        for p in c.category(Category::Super) {
            *count.entry(&p.store).or_default() += 1;
        }
        let first = count["Lidl"];
        assert_eq!(count.len(), 4);
        assert!(count.values().all(|&n| n == first), "{count:?}");
    }

    #[test]
    fn local_photos_exist() {
        let public = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/public");
        for p in Catalog::load().unwrap().photos() {
            let ok = p.photo.starts_with("https://") || public.join(&p.photo).is_file();
            assert!(ok, "{}: {}", p.id, p.photo);
        }
    }

    #[test]
    fn real_homes_replace_the_examples() {
        let real = r#"[{"id":"h","title":"Casă","city":"Iași","area":"Copou","price":100000,"usableArea":80,"photos":["https://x.ro/1.jpg"]}]"#;
        let c = Catalog::parse("[]", "[]", real, HOMES_EXAMPLE, "[]", "{}").unwrap();
        assert!(!c.example_homes);
        assert_eq!(c.products.len(), 1);
        assert_eq!(c.products[0].home.as_ref().unwrap().1.price_per_meter, 1250);
    }

    #[test]
    fn a_listing_can_leave_out_the_area_and_the_exact_year() {
        let rent = r#"[{"id":"h","title":"Garsonieră","city":"Iași","price":300,"yearRange":"1977 – 1990","photos":["https://x.ro/1.jpg"]}]"#;
        let c = Catalog::parse("[]", "[]", "[]", "[]", rent, "{}").unwrap();
        assert_eq!(c.products[0].size, "Iași");
        let facts = &c.products[0].home.as_ref().unwrap().0.facts;
        assert_eq!(
            facts[..],
            [("An construcție".to_owned(), "1977 – 1990".to_owned())]
        );
    }

    #[test]
    fn a_home_is_for_sale_or_to_rent_but_not_both() {
        let home = |id: &str, price: u32| {
            format!(
                r#"[{{"id":"{id}","title":"Casă","city":"Iași","area":"Copou","price":{price},"photos":["https://x.ro/1.jpg"],"url":"https://x.ro/{price}"}}]"#
            )
        };
        let parse = |sale: &str, rent: &str| Catalog::parse("[]", "[]", sale, "[]", rent, "{}");
        let c = parse(&home("a", 90_000), &home("b", 400)).unwrap();
        assert_eq!(c.homes(Deal::Buy).count(), 1);
        assert_eq!(c.homes(Deal::Rent).next().unwrap().id, "b");
        assert!(parse(&home("a", 90_000), &home("a", 400)).is_err());
        assert!(parse(&home("a", 90_000), &home("b", 90_000)).is_err());
    }

    #[test]
    fn numbers_are_written_the_romanian_way() {
        assert_eq!(ro_number(480.0), "480");
        assert_eq!(ro_number(1234.5), "1.234,5");
    }
}
