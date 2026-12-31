use crate::{
    Args,
    cities::City,
    http::Http,
    model::{Home, Kind, Mode},
    text,
};
use anyhow::{Context, Result};
use serde_json::Value;

/// A search result: enough to rule it out without opening the listing.
pub struct Hit {
    slug: String,
    pub price: Option<(f64, String)>,
    pub area: Option<f64>,
}

pub fn search(
    http: &Http,
    city: &City,
    kind: Kind,
    page: u32,
    mode: Mode,
    args: &Args,
) -> Result<Vec<Hit>> {
    let estate = if kind == Kind::Casa {
        "casa"
    } else {
        "apartament"
    };
    let (deal, transaction) = match mode {
        Mode::Rent => ("inchiriere", "RENT"),
        Mode::Sale => ("vanzare", "SELL"),
    };
    let mut url = format!(
        "https://www.storia.ro/ro/rezultate/{deal}/{estate}/{}?page={page}",
        city.storia
    );
    match kind {
        Kind::Garsoniera => url += "&roomsNumber=%5BONE%5D",
        Kind::Apartament => url += "&roomsNumber=%5BTWO%2CTHREE%2CFOUR%2CFIVE%2CSIX%5D",
        Kind::Casa => {}
    }
    if let Some(p) = args.min_price {
        url += &format!("&priceMin={p}");
    }
    if let Some(p) = args.max_price {
        url += &format!("&priceMax={p}");
    }
    let props = page_props(&http.page(&url)?)?;
    let items = props
        .pointer("/data/searchAds/items")
        .and_then(Value::as_array)
        .context("Storia results have no list of ads")?;
    let wanted = if kind == Kind::Casa { "HOUSE" } else { "FLAT" };

    Ok(items
        .iter()
        .filter(|i| i["estate"] == wanted && i["transaction"] == transaction)
        .filter(|i| in_city(&i["location"], city))
        .filter(|i| {
            !i["title"]
                .as_str()
                .is_some_and(|t| text::is_unsuitable(t, mode))
        })
        .filter_map(|i| {
            Some(Hit {
                slug: i["slug"].as_str()?.to_string(),
                price: i.pointer("/totalPrice/value").and_then(Value::as_f64).zip(
                    i.pointer("/totalPrice/currency")
                        .and_then(Value::as_str)
                        .map(String::from),
                ),
                area: i["areaInSquareMeters"].as_f64(),
            })
        })
        .collect())
}

/// Returns the home with its price still in the advertised currency.
pub fn listing(
    http: &Http,
    hit: &Hit,
    city: &City,
    kind: Kind,
    mode: Mode,
) -> Result<Option<(Home, f64, String)>> {
    let url = format!("https://www.storia.ro/ro/oferta/{}", hit.slug);
    let props = page_props(&http.page(&url)?)?;
    Ok(parse(&props["ad"], &url, city, kind, mode))
}

fn parse(
    ad: &Value,
    url: &str,
    city: &City,
    kind: Kind,
    mode: Mode,
) -> Option<(Home, f64, String)> {
    let at = &ad["attributes"];
    let one = |k: &str| at[k].as_str().or_else(|| at[k][0].as_str());
    let has = |k: &str, v: &str| at[k].as_array().is_some_and(|a| a.iter().any(|x| x == v));

    let price = ad["characteristics"]
        .as_array()?
        .iter()
        .find(|c| c["key"] == "price")?;
    let amount: f64 = price["value"].as_str()?.parse().ok()?;
    let currency = price["currency"].as_str()?.to_string();
    let ad_title = ad["title"].as_str()?.trim().to_string();
    let rooms = one("rooms_num")
        .and_then(|r| r.parse().ok())
        .or_else(|| text::rooms(&ad_title))?;
    let number = |k: &str| {
        one(k)
            .and_then(|v| v.parse::<f64>().ok())
            .map(|v| v.round() as u32)
    };

    let furniture = has("equipment_types", "furniture") || has("extras_types", "furniture");
    let appliances = ["fridge", "stove", "oven", "washing_machine", "dishwasher"]
        .iter()
        .filter(|a| has("equipment_types", a))
        .count();

    Some((
        Home {
            id: ad["id"].to_string(),
            title: kind.title(rooms),
            city: city.name.into(),
            area: ad
                .pointer("/location/reverseGeocoding/locations")
                .and_then(Value::as_array)
                .and_then(|l| {
                    ["district", "residential", "sector"]
                        .iter()
                        .find_map(|lvl| l.iter().find(|x| x["locationLevel"] == *lvl))
                })
                .and_then(|l| l["name"].as_str())
                .map(Into::into),
            usable_area: number("m")?,
            rooms,
            floor: floor(
                one("floor_no"),
                one("building_floors_num"),
                one("floors_num"),
            ),
            year: number("build_year").filter(|y| (1800..=2040).contains(y)),
            layout: match one("divisioning_type") {
                Some("detached") => Some("decomandat".into()),
                Some("semidetached") => Some("semidecomandat".into()),
                _ => None,
            },
            furnishing: match (furniture, appliances >= 2) {
                (true, true) => Some("mobilat și utilat".into()),
                (true, false) => Some("mobilat".into()),
                _ => None,
            },
            heating: match one("heating").or_else(|| one("heating_types")) {
                Some("gas") => Some("centrală pe gaz".into()),
                Some("urban") => Some("termoficare".into()),
                Some("electrical") => Some("electrică".into()),
                Some("heat_pump") => Some("pompă de căldură".into()),
                Some("stove") => Some("sobe".into()),
                _ => None,
            },
            balcony: if has("extras_types", "balcony") {
                Some("balcon".into())
            } else if has("extras_types", "terrace") {
                Some("terasă".into())
            } else {
                None
            },
            parking: has("extras_types", "garage").then(|| "garaj".into()),
            description: text::html_to_text(ad["description"].as_str()?),
            photos: ad["images"]
                .as_array()?
                .iter()
                .filter(|i| i["isFloorPlan"] != true)
                .filter_map(|i| Some(format!("{};s=1280x1024;q=80", i["url"].as_str()?)))
                .collect(),
            source: mode.price_source("storia.ro"),
            url: url.into(),
            kind: Some(kind),
            ad_title,
            land_area: number("terrain_area").filter(|_| kind == Kind::Casa),
            storia_id: storia_id(url),
            ..Default::default()
        },
        amount,
        currency,
    ))
}

fn floor(no: Option<&str>, of: Option<&str>, house_floors: Option<&str>) -> Option<String> {
    let Some(no) = no else {
        return Some(match house_floors? {
            "ground_floor" => "parter".into(),
            "one_floor" => "1 etaj".into(),
            "two_floors" => "2 etaje".into(),
            "more" => "peste 2 etaje".into(),
            _ => return None,
        });
    };
    let no = match no {
        "ground_floor" => "parter".to_string(),
        "cellar" => "demisol".into(),
        "garret" => "mansardă".into(),
        "floor_higher_10" => "peste 10".into(),
        other => other.strip_prefix("floor_")?.to_string(),
    };
    Some(match of {
        Some(of) => format!("{no} din {of}"),
        None => no,
    })
}

/// Storia pads short result lists with ads from other places.
fn in_city(location: &Value, city: &City) -> bool {
    location
        .pointer("/reverseGeocoding/locations")
        .and_then(Value::as_array)
        .is_some_and(|l| l.iter().any(|x| x["id"] == city.storia))
}

/// `.../oferta/some-title-IDJBov` -> `JBov`
pub fn storia_id(url: &str) -> Option<String> {
    let id = url
        .split(['?', '#'])
        .next()?
        .trim_end_matches(".html")
        .rsplit_once("-ID")?
        .1;
    url.contains("storia.ro").then(|| id.to_string())
}

fn page_props(html: &str) -> Result<Value> {
    let start = html
        .find(r#"<script id="__NEXT_DATA__""#)
        .context("Storia page has no embedded data")?;
    let json = html[start..]
        .split_once('>')
        .and_then(|(_, r)| r.split_once("</script>"))
        .context("Storia page is cut short")?
        .0;
    let mut data: Value = serde_json::from_str(json)?;
    Ok(data["props"]["pageProps"].take())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn floors() {
        assert_eq!(floor(Some("floor_7"), Some("8"), None).unwrap(), "7 din 8");
        assert_eq!(floor(Some("ground_floor"), None, None).unwrap(), "parter");
        assert_eq!(floor(None, None, Some("one_floor")).unwrap(), "1 etaj");
        assert_eq!(floor(None, None, None), None);
    }

    #[test]
    fn ids() {
        assert_eq!(
            storia_id("https://www.storia.ro/ro/oferta/a-b-IDJBov").unwrap(),
            "JBov"
        );
        assert_eq!(
            storia_id("https://www.olx.ro/d/oferta/a-b-IDkNAmn.html"),
            None
        );
    }
}
