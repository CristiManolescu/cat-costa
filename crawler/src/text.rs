//! Reading facts out of listing text, and masking what the game must not show.

use crate::model::{Home, Kind, Mode};
use regex::Regex;
use std::sync::LazyLock;

macro_rules! re {
    ($pat:expr) => {{
        static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new($pat).unwrap());
        &*RE
    }};
}

/// Lowercase, without Romanian diacritics.
pub fn fold(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'ă' | 'â' | 'á' | 'à' => 'a',
            'î' => 'i',
            'ș' | 'ş' => 's',
            'ț' | 'ţ' => 't',
            'ö' | 'ő' => 'o',
            'é' => 'e',
            '²' => '2',
            c => c,
        })
        .filter(|c| !('\u{300}'..='\u{36f}').contains(c))
        .collect()
}

pub fn slug(s: &str) -> String {
    re!(r"[^a-z0-9]+")
        .replace_all(&fold(s), "-")
        .trim_matches('-')
        .to_string()
}

pub fn html_to_text(html: &str) -> String {
    let s = re!(r"(?i)<li[^>]*>").replace_all(html, "\n- ");
    let s = re!(r"(?i)<br\s*/?>|</(?:p|li|ul|ol|div|h\d)>").replace_all(&s, "\n");
    let s = re!(r"<[^>]+>").replace_all(&s, "");
    let s = html_escape::decode_html_entities(&s).replace(['\u{a0}', '\r'], " ");
    let s = re!(r"[ \t]+").replace_all(&s, " ");
    let s = re!(r" ?\n ?").replace_all(&s, "\n");
    re!(r"\n{3,}").replace_all(&s, "\n\n").trim().to_string()
}

fn count(word: &str) -> Option<u32> {
    Some(match word {
        "o" | "un" | "una" => 1,
        "doua" => 2,
        "trei" => 3,
        "patru" => 4,
        n => n.parse().ok()?,
    })
}

pub fn rooms(text: &str) -> Option<u32> {
    let t = fold(text);
    let c = re!(r"\b(\d{1,2}|o|doua|trei|patru)\s*-?\s*(?:camere|camera|cam)\b").captures(&t)?;
    count(&c[1]).filter(|n| (1..=20).contains(n))
}

/// Not a home of the kind we want: offices, worker housing, short stays, shared
/// rooms, land, auctions, people looking for a home, or the other kind of offer.
pub fn is_unsuitable(title: &str, mode: Mode) -> bool {
    let t = fold(title);
    let other_offer = match mode {
        Mode::Rent => is_for_sale(&t),
        Mode::Sale => re!(r"\b(?:de inchiriat|inchiriez|inchiriem|inchiriere)\b").is_match(&t),
    };
    other_offer
        || re!(r"\b(?:birou\w*|sediu\w*|clinic\w*|cabinet\w*|spati\w+ (?:tehnic\w*|comercial\w*|de birou\w*|medical\w*)|comercial\w*|pretabil\w*|gradinita|after ?school|muncitor\w*|regim hotelier|hotelier|cazare|pe zi|coleg\w*|caut|cautam|cumpar|hala|depozit\w*|multifunctional\w*|pensiune|camin|licitati\w*|executare silita|cota parte|modular\w*|container\w*|test|anunt de proba)\b|^\W*(?:de vanzare |vand )?(?:teren|garaj|parcare|loc de parcare|boxa)\b")
            .is_match(&t)
        // One ad for several homes: its price fits none of them in particular.
        || re!(r"^\W*(?:(?:de|spre) (?:inchiriat|vanzare) |inchiri\w+ |vand |vanzare |vindem )?(?:apartamente|garsoniere|case|vile|duplexuri)\b").is_match(&t)
}

/// A sale posted among the rentals.
pub fn is_for_sale(text: &str) -> bool {
    re!(r"\b(?:vand|vindem|se vinde|(?:de|spre) vanzare)\b").is_match(&fold(text))
}

/// The title names another type than the one the ad is filed under.
pub fn is_misfiled(title: &str, kind: Kind) -> bool {
    let t = fold(title);
    match kind {
        Kind::Garsoniera => re!(r"^\W*(?:casa|vila|duplex)\b").is_match(&t),
        _ => t.contains("garsonier"),
    }
}

/// Rented by the night or for events: the price is not a monthly rent. Ads that
/// only say "no short stays" are lost too, which costs little.
pub fn is_short_stay(text: &str) -> bool {
    re!(r"\bregim hotelier|\bhoteliera?\b|(?:/|\bpe|\bper|\bo)\s*(?:noapte|nopti|zi\b)|\b(?:lei|euro?|ron|€)\s*(?:noapte|zi)\b|\bcheck[- ]?in\b|\b(?:pentru|pt\.?) (?:petreceri|evenimente)\b|\brevelion|\btargul? de craciun|\bairbnb\b|\bbooking\b")
        .is_match(&fold(text))
}

/// Finds which of a city's neighbourhoods an ad is about: named in the title,
/// or in the text as "zona X" or "cartierul X".
pub fn find_area<'a>(
    title: &str,
    description: &str,
    areas: impl Iterator<Item = &'a String>,
) -> Option<String> {
    let (title, description) = (fold(title), fold(description));
    let mut areas: Vec<_> = areas.collect();
    areas.sort_by_key(|a| (std::cmp::Reverse(a.len()), a.as_str()));
    let named = |pattern: &str, text: &str| {
        areas.iter().find(|a| {
            let name = regex::escape(&fold(a));
            Regex::new(&format!(r"{pattern}\b{name}\b"))
                .unwrap()
                .is_match(text)
        })
    };
    named("", &title)
        .or_else(|| named(r"\b(?:zona|cartier(?:ul)?) ", &description))
        .map(|a| a.to_string())
}

/// Fills in the fields the site gave no structured value for.
pub fn fill_from_text(h: &mut Home) {
    let t = fold(&format!("{}\n{}", h.ad_title, h.description));

    if h.baths.is_none() {
        h.baths = re!(r"\b(?:(\d)\s*|(o|un|una|doua|trei|patru)\s+)(?:bai|baie|grupuri sanitare|grup sanitar)\b")
            .captures(&t)
            .and_then(|c| count(c.get(1).or(c.get(2))?.as_str()))
            .filter(|n| *n > 0);
    }
    // OLX gives the floor but not the height of the building.
    if let Some(no) = h.floor.as_deref().filter(|f| !f.contains("din")) {
        h.floor = re!(r"\betaj(?:ul)?\s*:?\s*(\d{1,2})\s*(?:din|/)\s*(\d{1,2})\b")
            .captures(&t)
            .filter(|c| &c[1] == no)
            .map(|c| format!("{no} din {}", &c[2]))
            .or_else(|| h.floor.clone());
    }
    if h.layout.is_none() {
        h.layout = re!(r"\b(?:(semi|ne)[- ]?)?decomandat|\bcircular\b")
            .captures(&t)
            .map(|c| {
                match c.get(1).map(|m| m.as_str()) {
                    Some("semi") => "semidecomandat",
                    Some(_) => "nedecomandat",
                    None if &c[0] == "circular" => "circular",
                    None => "decomandat",
                }
                .into()
            });
    }
    if h.furnishing.is_none() {
        h.furnishing = if re!(r"\bnemobilat").is_match(&t) {
            Some("nemobilat")
        } else if re!(r"\b(?:partial|semi)[- ]?mobilat").is_match(&t) {
            Some("parțial mobilat")
        } else if re!(r"\bmobilat\w*(?: complet)?(?:,| si| &|/) ?(?:complet )?utilat").is_match(&t)
        {
            Some("mobilat și utilat")
        } else if re!(r"\bmobilat").is_match(&t) {
            Some("mobilat")
        } else {
            None
        }
        .map(Into::into);
    }
    // "Centrală proprie" says more than the site's own "gas".
    if re!(r"\bcentrala (?:termica )?(?:proprie|individuala)\b").is_match(&t) {
        h.heating = Some("centrală proprie".into());
    } else if h.heating.is_none() && re!(r"\btermoficare\b").is_match(&t) {
        h.heating = Some("termoficare".into());
    }
    if let Some(c) = re!(r"\b(\d|doua|trei|patru) (balcoane|terase)\b").captures(&t) {
        h.balcony = count(&c[1]).map(|n| format!("{n} {}", &c[2]));
    } else if h.balcony.is_none() && !re!(r"\bfara (?:balcon|terasa)").is_match(&t) {
        h.balcony = if re!(r"\bbalcon\b").is_match(&t) {
            Some("balcon".into())
        } else if re!(r"\bterasa\b").is_match(&t) {
            Some("terasă".into())
        } else {
            None
        };
    }
    if h.parking.is_none() && !re!(r"\bfara (?:loc de )?(?:parcare|garaj)").is_match(&t) {
        h.parking = if re!(r"\b(?:parcare\w*|parking|garaj) (?:\w+ )?subteran").is_match(&t) {
            Some("parcare subterană")
        } else if re!(r"\bgaraj\b").is_match(&t) {
            Some("garaj")
        } else if re!(r"\bloc(?:uri)? (?:propriu |privat )?de parcare\b").is_match(&t) {
            Some("loc de parcare")
        } else {
            None
        }
        .map(Into::into);
    }
    if h.energy.is_none() {
        h.energy = re!(r"\bclasa (?:de )?(?:eficienta )?energetica\s*:?\s*([a-g])\b")
            .captures(&t)
            .map(|c| c[1].to_uppercase());
    }
    if h.year.is_none() {
        h.year = re!(r"\b(?:an(?:ul)? (?:de )?constructi\w*|construit\w*(?: in)?(?: anul)?|bloc(?: nou)?(?: din)?(?: anul)?)\s*:?\s*(19\d\d|20[0-3]\d)\b")
            .captures(&t)
            .and_then(|c| c[1].parse().ok());
    }
    if h.built_area.is_none() {
        h.built_area = re!(
            r"\bsuprafata construita(?: de)?\s*:?\s*(\d{2,4})\b|\b(\d{2,4})\s*(?:mp|m2) construi"
        )
        .captures(&t)
        .and_then(|c| c.get(1).or(c.get(2))?.as_str().parse().ok())
        .filter(|b| *b >= h.usable_area && *b <= h.usable_area * 3);
    }
}

const PRICE_MASK: &str = "[preț ascuns]";
const PHONE_MASK: &str = "[telefon ascuns]";

/// Masks amounts of money, phone numbers, links, e-mail addresses and house numbers: what would give
/// away the price, or where and whose the home is. `amounts` are the known prices, which are masked
/// even where the text gives no currency. Names of people and agencies are not recognised.
pub fn redact(s: &str, amounts: &[u32]) -> String {
    let s = re!(r"(?i)\S+@\S+\.\w+|(?:https?://|\bwww\.)\S+|\b[\w-]+\.(?:ro|com|eu)\b(?:/\S*)?")
        .replace_all(s, "[link ascuns]");
    // also "0754 opt șapte trei" and "07******31"
    let s = re!(r"(?i)\b07\d{0,2}(?:[ .\-]*(?:\d{1,3}|\*+|zero|unu|doi|dou[aă]|trei|patru|cinci|[sșş]ase|[sșş]apte|opt|nou[aă])){2,}")
        .replace_all(&s, PHONE_MASK);
    let s = re!(r"(?i)\b((?:str(?:ada|\.)|b-?dul|bd\.|bulevardul|calea|aleea|[sșş]os(?:eaua|\.))[^\n,;:]{2,40}?[ ,]\s*nr\.?\s*)\d+(?:\s?[\-–/]\s?\d+)?(?:[a-z]\b)?")
        .replace_all(&s, "${1}[ascuns]");
    let s = re!(r"\b((?i:str(?:ada|\.)|b-?dul|bd\.|bulevardul|calea|aleea|[sșş]os(?:eaua|\.))\s*(?:\p{Lu}[\p{L}.\-]*\s+){1,4})\d+(?:-\d+)?[A-Z]?\b")
        .replace_all(&s, "${1}[ascuns]");
    let s = re!(r"(?:(?:\+|\b)40|\b0)[ .\-/]?[237]\d{1,2}(?:[ .\-/]?\d{2,3}){2,3}\b")
        .replace_all(&s, PHONE_MASK);
    let s = re!(r"(?i)\d(?:[\d.,]|\s\d{3}\b)*\s*(?:(?:de\s+)?mii\s*|k\s*)?(?:de\s+)?(?:€|euro\b|eur\b|lei\b|ron\b)(?:\s*/\s*lun[aă])?").replace_all(&s, PRICE_MASK);
    // "1200e", but not "P+10 E"
    let s = re!(r"(?i)\b\d[\d.,]*\d{2}e\b").replace_all(&s, PRICE_MASK);
    let s = re!(r"(?i)(?:€|\beuro?\b)\s*:?\s*\d[\d.,]+").replace_all(&s, PRICE_MASK);
    let s = re!(r"(?i)\b(chiri[ae]\w*|pre[tțţ]\w*|garan[tțţ]i[ea]\w*)(\s*[:\-–=]?\s*)\d[\d.,]{2,}")
        .replace_all(&s, format!("${{1}}${{2}}{PRICE_MASK}"));
    // the first half of "400-450 euro", and "800 garanție"
    let s = re!(r"\d[\d.,]*\s*[-–]\s*\[preț ascuns\]").replace_all(&s, PRICE_MASK);
    let s =
        re!(r"(?i)\b\d[\d.,]*\d{2}(\s*garan[tțţ])").replace_all(&s, format!("{PRICE_MASK}${{1}}"));
    let mut s = s.into_owned();
    for &n in amounts.iter().filter(|n| **n >= 100) {
        // 1250000 is also written 1.250.000, 1 250 000 or 1,250,000.
        let digits = n.to_string();
        let mut pattern = String::new();
        for (i, d) in digits.chars().enumerate() {
            if i > 0 && (digits.len() - i) % 3 == 0 {
                pattern += "[., ]?";
            }
            pattern.push(d);
        }
        let known = Regex::new(&format!(r"\b{pattern}\b")).unwrap();
        s = known.replace_all(&s, PRICE_MASK).into_owned();
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filled(desc: &str) -> Home {
        let mut h = Home {
            description: desc.into(),
            usable_area: 50,
            ..Default::default()
        };
        fill_from_text(&mut h);
        h
    }

    #[test]
    fn folds_and_slugs() {
        assert_eq!(slug("Târgu Mureș"), "targu-mures");
        assert_eq!(slug("Cluj-Napoca"), "cluj-napoca");
    }

    #[test]
    fn converts_html() {
        assert_eq!(
            html_to_text("<p>Unu &amp; doi</p><p></p><ul><li>a</li></ul>x<br/>y"),
            "Unu & doi\n\n- a\n\nx\ny"
        );
    }

    #[test]
    fn reads_facts() {
        let h = filled(
            "Apartament semidecomandat, mobilat și utilat, 2 băi, două balcoane, centrală proprie, loc de parcare, bloc din 2015, clasa energetică B, suprafața construită 62 mp",
        );
        assert_eq!(h.layout.as_deref(), Some("semidecomandat"));
        assert_eq!(h.furnishing.as_deref(), Some("mobilat și utilat"));
        assert_eq!(h.baths, Some(2));
        assert_eq!(h.balcony.as_deref(), Some("2 balcoane"));
        assert_eq!(h.heating.as_deref(), Some("centrală proprie"));
        assert_eq!(h.parking.as_deref(), Some("loc de parcare"));
        assert_eq!(h.year, Some(2015));
        assert_eq!(h.energy.as_deref(), Some("B"));
        assert_eq!(h.built_area, Some(62));
    }

    #[test]
    fn does_not_invent_facts() {
        let h = filled("Apartament nemobilat, fără balcon, fără loc de parcare.");
        assert_eq!(h.furnishing.as_deref(), Some("nemobilat"));
        assert!(h.balcony.is_none() && h.parking.is_none() && h.baths.is_none());
        assert!(h.year.is_none() && h.layout.is_none() && h.energy.is_none());
    }

    #[test]
    fn counts_rooms() {
        assert_eq!(rooms("Apartament 3 camere"), Some(3));
        assert_eq!(rooms("Casă cu patru camere"), Some(4));
        assert_eq!(rooms("Casă frumoasă"), None);
    }

    #[test]
    fn masks_money_and_phones_only() {
        for s in [
            "Chirie: 420 €/lună",
            "1.200 euro",
            "1 200 EUR",
            "€420",
            "Preț 550",
            "2100 lei",
            "chiria este 420",
            "nemobilat, 1200e",
            "185.000 de euro",
            "90 mii euro",
            "90 de mii de euro",
            "120k €",
            "Chirie: 400-450 euro",
            "350 - 420 €",
            "800garantia",
        ] {
            let r = redact(s, &[420]);
            assert!(!r.chars().any(|c| c.is_ascii_digit()), "{s} -> {r}");
        }
        assert_eq!(
            redact("tel 0722 123 456, sau +40722123456", &[]),
            "tel [telefon ascuns], sau [telefon ascuns]"
        );
        for s in [
            "tel 0754 opt sapte trei doi",
            "07******31",
            "07********",
            "07.54 123 456",
        ] {
            let r = redact(s, &[]);
            assert!(r.ends_with(PHONE_MASK) && !r.contains("07"), "{s} -> {r}");
        }
        for s in ["1250000", "1.250.000", "1 250 000", "1,250,000"] {
            assert_eq!(redact(s, &[1_250_000]), PRICE_MASK, "{s}");
        }
        let keep = "2 camere, 54 mp, etaj 3 din 10, construit in 1978, zona 1 Mai, la 420 m de metrou, bloc P+10 E, la 5 minute de strada Palas";
        assert_eq!(redact(keep, &[600]), keep);
    }

    #[test]
    fn masks_links_and_house_numbers() {
        assert_eq!(
            redact("vezi www.casa.ro/a-1 sau casa.ro, ion@casa.ro", &[]),
            "vezi [link ascuns] sau [link ascuns], [link ascuns]"
        );
        for s in [
            "Strada Rezervelor nr. 56, bloc",
            "str. Oașului nr. 271.",
            "strada Ciurchi, nr. 148–150",
            "pe strada Dorobanților 15, în",
            "Str.Rubinului nr 7D,Vila",
            "Strada Târgoviște nr 12 ",
            "strada București 41-45!",
        ] {
            let r = redact(s, &[]);
            assert!(
                r.contains("[ascuns]") && !r.chars().any(|c| c.is_ascii_digit()),
                "{s} -> {r}"
            );
        }
        for s in ["pe strada Bucuresti, la 5 minute", "calea ferata, 3 camere"] {
            assert_eq!(redact(s, &[]), s);
        }
    }

    #[test]
    fn rejects_sales() {
        assert!(is_for_sale("Vând casă în Craiova"));
        assert!(!is_for_sale("De închiriat, aproape de magazine"));
    }

    #[test]
    fn rejects_misfiled_ads() {
        assert!(is_misfiled("Garsonieră de închiriat", Kind::Casa));
        assert!(is_misfiled("Casa de inchiriat", Kind::Garsoniera));
        assert!(!is_misfiled("Garsonieră Iris", Kind::Garsoniera));
        assert!(!is_misfiled("Casă cu 4 camere", Kind::Casa));
    }

    #[test]
    fn rejects_short_stays() {
        for s in [
            "230 euro/ noapte in weekend",
            "Casa in regim hotelier",
            "150 lei pe zi",
            "Exclusiv pt petreceri private",
        ] {
            assert!(is_short_stay(s), "{s}");
        }
        assert!(!is_short_stay(
            "Camera de zi luminoasă, minimum 12 luni, disponibil imediat"
        ));
    }

    #[test]
    fn finds_areas() {
        let areas = ["Marasti".to_string(), "Buna Ziua".into(), "Iris".into()];
        let find = |t: &str, d: &str| find_area(t, d, areas.iter());
        assert_eq!(find("2 camere Mărăști", "").as_deref(), Some("Marasti"));
        assert_eq!(
            find("2 camere", "situat în zona Bună Ziua").as_deref(),
            Some("Buna Ziua")
        );
        assert_eq!(find("2 camere", "la 10 minute de Iris"), None);
    }

    #[test]
    fn rejects_non_homes() {
        assert!(is_unsuitable(
            "Clădire pretabilă clinică medicală",
            Mode::Rent
        ));
        assert!(is_unsuitable("Cazare muncitori 3 camere", Mode::Rent));
        assert!(is_unsuitable("Vând teren intravilan", Mode::Sale));
        assert!(is_unsuitable("Case modulare extensibile", Mode::Sale));
        assert!(is_unsuitable("Test apartment", Mode::Sale));
        assert!(is_unsuitable(
            "De închiriat apartamente 2 și 3 camere",
            Mode::Rent
        ));
        assert!(!is_unsuitable(
            "Garsonieră bloc apartamente Astra",
            Mode::Sale
        ));
        for mode in [Mode::Rent, Mode::Sale] {
            assert!(!is_unsuitable("Apartament 2 camere Mărăști", mode));
        }
    }

    #[test]
    fn rejects_the_other_kind_of_offer() {
        let (sale, rent) = ("Vând casă cu garaj", "Casă de închiriat");
        assert!(is_unsuitable(sale, Mode::Rent) && !is_unsuitable(sale, Mode::Sale));
        assert!(is_unsuitable(rent, Mode::Sale) && !is_unsuitable(rent, Mode::Rent));
    }
}
