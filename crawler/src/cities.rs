//! Each site names the same city differently, so the mapping lives here.
//! To add a city, open it on each site and copy the slugs from the address bar.
//! Storia writes a hyphen as `--` and a space as `-`.

#[derive(Debug, PartialEq)]
pub struct City {
    /// What the user types in `--cities`; also the slug imobiliare.ro uses.
    pub key: &'static str,
    pub name: &'static str,
    /// `county/city`, also the prefix of Storia location ids.
    pub storia: &'static str,
    pub olx: &'static str,
    /// Suffix of the county sitemap on imobiliare.ro.
    pub imobiliare: &'static str,
}

const fn c(
    key: &'static str,
    name: &'static str,
    storia: &'static str,
    olx: &'static str,
    imobiliare: &'static str,
) -> City {
    City {
        key,
        name,
        storia,
        olx,
        imobiliare,
    }
}

pub static CITIES: &[City] = &[
    c(
        "bucuresti",
        "București",
        "bucuresti",
        "bucuresti",
        "bucuresti",
    ),
    c(
        "cluj-napoca",
        "Cluj-Napoca",
        "cluj/cluj--napoca",
        "cluj-napoca",
        "judetul-cluj",
    ),
    c(
        "timisoara",
        "Timișoara",
        "timis/timisoara",
        "timisoara",
        "judetul-timis",
    ),
    c("iasi", "Iași", "iasi/iasi", "iasi_39939", "judetul-iasi"),
    c(
        "brasov",
        "Brașov",
        "brasov/brasov",
        "brasov",
        "judetul-brasov",
    ),
    c(
        "constanta",
        "Constanța",
        "constanta/constanta",
        "constanta",
        "judetul-constanta",
    ),
    c("sibiu", "Sibiu", "sibiu/sibiu", "sibiu", "judetul-sibiu"),
    c(
        "oradea",
        "Oradea",
        "bihor/oradea",
        "oradea",
        "judetul-bihor",
    ),
    c(
        "craiova",
        "Craiova",
        "dolj/craiova",
        "craiova",
        "judetul-dolj",
    ),
    c(
        "ploiesti",
        "Ploiești",
        "prahova/ploiesti",
        "ploiesti",
        "judetul-prahova",
    ),
    c("arad", "Arad", "arad/arad", "arad", "judetul-arad"),
    c(
        "pitesti",
        "Pitești",
        "arges/pitesti",
        "pitesti",
        "judetul-arges",
    ),
    c(
        "galati",
        "Galați",
        "galati/galati",
        "galati",
        "judetul-galati",
    ),
    c("bacau", "Bacău", "bacau/bacau", "bacau", "judetul-bacau"),
    c(
        "suceava",
        "Suceava",
        "suceava/suceava",
        "suceava",
        "judetul-suceava",
    ),
    c(
        "targu-mures",
        "Târgu Mureș",
        "mures/targu-mures",
        "targu-mures",
        "judetul-mures",
    ),
    c(
        "alba-iulia",
        "Alba Iulia",
        "alba/alba-iulia",
        "alba-iulia",
        "judetul-alba",
    ),
    c(
        "baia-mare",
        "Baia Mare",
        "maramures/baia-mare",
        "baia-mare",
        "judetul-maramures",
    ),
];

pub fn parse_city(s: &str) -> Result<&'static City, String> {
    let key = crate::text::slug(s);
    CITIES.iter().find(|c| c.key == key).ok_or_else(|| {
        let known: Vec<_> = CITIES.iter().map(|c| c.key).collect();
        format!("unknown city, use one of: {}", known.join(", "))
    })
}
