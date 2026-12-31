mod cities;
mod http;
mod imobiliare;
mod model;
mod olx;
mod store;
mod storia;
mod text;

use anyhow::{Context, Result, bail, ensure};
use cities::{City, parse_city};
use clap::{ArgAction, Parser};
use http::{Blocked, Http};
use model::{Home, Kind, Link, Mode, Source};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Duration,
};

/// Collects homes for sale and to rent from storia.ro and olx.ro for the game: api/data/homes.json
/// and api/data/homes-rent.json. Also collects links to imobiliare.ro listings, without prices.
#[derive(Parser)]
#[command(version)]
pub struct Args {
    /// Homes for sale, to rent, or both, comma-separated
    #[arg(long, value_enum, value_delimiter = ',', default_value = "sale,rent")]
    mode: Vec<Mode>,
    /// Keep the listings from earlier runs and add new ones to them
    #[arg(long)]
    add: bool,
    /// How many full listings to collect, for each mode
    #[arg(long, default_value_t = 50)]
    limit: usize,
    /// Cities, comma-separated
    #[arg(long, value_delimiter = ',', value_parser = parse_city,
          default_value = "bucuresti,cluj-napoca,timisoara,iasi,brasov,constanta,sibiu,oradea,craiova,ploiesti")]
    cities: Vec<&'static City>,
    /// Property types, comma-separated
    #[arg(
        long,
        value_enum,
        value_delimiter = ',',
        default_value = "apartament,garsoniera,casa"
    )]
    types: Vec<Kind>,
    /// Sites, comma-separated
    #[arg(
        long,
        value_enum,
        value_delimiter = ',',
        default_value = "storia,olx,imobiliare"
    )]
    sources: Vec<Source>,
    /// Lowest price in EUR (per month for rent, total for sale)
    #[arg(long)]
    pub min_price: Option<u32>,
    /// Highest price in EUR (per month for rent, total for sale)
    #[arg(long)]
    pub max_price: Option<u32>,
    #[arg(long)]
    min_rooms: Option<u32>,
    #[arg(long)]
    max_rooms: Option<u32>,
    /// Smallest usable area, m²
    #[arg(long)]
    min_area: Option<u32>,
    /// Largest usable area, m²
    #[arg(long)]
    max_area: Option<u32>,
    /// Skip listings with fewer photos
    #[arg(long, default_value_t = 3)]
    min_photos: usize,
    /// Keep at most this many photos per listing
    #[arg(long, default_value_t = 8)]
    max_photos: usize,
    /// Save the photos in the site instead of linking to them
    #[arg(long, action = ArgAction::Set, default_value_t = false, num_args = 0..=1, default_missing_value = "true")]
    download_photos: bool,
    /// Mask prices, phone numbers, links and house numbers in the listing text
    #[arg(long, action = ArgAction::Set, default_value_t = true, num_args = 0..=1, default_missing_value = "true")]
    hide_prices: bool,
    /// How many imobiliare.ro links to collect, for each mode
    #[arg(long, default_value_t = 50)]
    links_limit: usize,
    /// Result pages to read at most, per site, city and type
    #[arg(long, default_value_t = 3)]
    max_pages: u32,
    /// Pause between two requests to the same site, in milliseconds
    #[arg(long, default_value_t = 1000)]
    delay_ms: u64,
    /// Lei per euro, for prices in lei. Default: today's BNR rate
    #[arg(long)]
    ron_per_eur: Option<f64>,
    /// Where the game reads its listings
    #[arg(long, default_value = "api/data")]
    data_dir: PathBuf,
    /// The site's public folder, for the photos
    #[arg(long, default_value = "web/public")]
    public_dir: PathBuf,
    /// Where the imobiliare.ro links go
    #[arg(long, default_value = "crawler/output")]
    links_dir: PathBuf,
}

fn main() -> Result<()> {
    let args = Args::parse();
    for mode in &args.mode {
        let range = mode.plausible_price();
        ensure!(
            args.max_price.is_none_or(|p| p >= *range.start())
                && args.min_price.is_none_or(|p| p <= *range.end()),
            "the price limits make no sense for --mode {}: prices there run from {} to {} EUR. With price limits, collect one mode at a time",
            mode.name(),
            range.start(),
            range.end()
        );
    }
    let http = Http::new(Duration::from_millis(args.delay_ms));
    let rate = Rate::new(&http, args.ron_per_eur);
    let mut failed = vec![];
    // One after the other, so that each site is asked for one page at a time.
    for &mode in &args.mode {
        eprintln!("collecting homes, --mode {}", mode.name());
        if let Err(e) = run(&http, &args, mode, &rate) {
            eprintln!("error: {e:#}");
            failed.push(mode.name());
        }
    }
    ensure!(
        failed.is_empty(),
        "nothing was saved for: {}",
        failed.join(", ")
    );
    Ok(())
}

fn run(http: &Http, args: &Args, mode: Mode, rate: &Rate) -> Result<()> {
    let homes_file = args.data_dir.join(mode.homes_file());
    // Before the crawl, so a wrong folder or a broken file shows at once.
    let (kept, replaced) = store::read(&homes_file, args.add)?;

    let (mut homes, (links, areas)) = std::thread::scope(|s| {
        let links = s.spawn(|| collect_links(http, args, mode));
        (
            collect_homes(http, args, mode, rate, &kept),
            links.join().expect("imobiliare.ro thread panicked"),
        )
    });
    finish(&mut homes, areas, args);

    let wants_homes = args.limit > 0 && args.sources.iter().any(|s| *s != Source::Imobiliare);
    if !homes.is_empty() {
        if args.download_photos {
            download_photos(http, &mut homes, &args.public_dir)?;
        }
        store::write(&homes_file, &kept, &homes)?;
        store::remove_unused_photos(&args.public_dir, &replaced, &homes);
        println!(
            "wrote {}: {} new listings, and kept {}",
            homes_file.display(),
            homes.len(),
            kept.len()
        );
    }
    if !links.is_empty() {
        let file = args.links_dir.join(mode.links_file());
        store::write(&file, &[], &links)?;
        println!("wrote {}: {} links", file.display(), links.len());
    }
    summary(&homes, &links, mode);
    if wants_homes && homes.len() < args.limit {
        eprintln!(
            "warning: found {} of the {} listings asked for",
            homes.len(),
            args.limit
        );
    }
    ensure!(!homes.is_empty() || !links.is_empty(), "nothing found");
    ensure!(!wants_homes || !homes.is_empty(), "no full listings found");
    Ok(())
}

enum Candidate {
    Storia(storia::Hit),
    Olx(Box<(Home, f64, String)>),
}

/// The results of one site for one city and one type.
struct Bucket {
    source: Source,
    city: &'static City,
    kind: Kind,
    page: u32,
    queue: VecDeque<Candidate>,
    done: bool,
    taken: usize,
}

struct Rate<'a> {
    http: &'a Http,
    ron_per_eur: OnceLock<Option<f64>>,
}

impl<'a> Rate<'a> {
    fn new(http: &'a Http, fixed: Option<f64>) -> Self {
        let ron_per_eur = OnceLock::new();
        if fixed.is_some() {
            let _ = ron_per_eur.set(fixed);
        }
        Self { http, ron_per_eur }
    }

    fn to_eur(&self, amount: f64, currency: &str) -> Option<u32> {
        let eur = match currency {
            "EUR" => amount,
            "RON" => {
                let rate = self.ron_per_eur.get_or_init(|| {
                    bnr_rate(self.http)
                        .inspect_err(|e| eprintln!("warning: no BNR rate ({e:#}); skipping prices in lei. Set RON_PER_EUR"))
                        .ok()
                });
                amount / (*rate)?
            }
            _ => return None,
        };
        Some(eur.round() as u32)
    }
}

fn bnr_rate(http: &Http) -> Result<f64> {
    let xml = http.page("https://curs.bnr.ro/nbrfxrates.xml")?;
    let rate: f64 = xml
        .split_once(r#"currency="EUR">"#)
        .and_then(|(_, r)| r.split_once('<'))
        .context("no EUR rate in the BNR file")?
        .0
        .parse()?;
    if !(1.0..100.0).contains(&rate) {
        bail!("implausible rate {rate}");
    }
    Ok(rate)
}

/// What has been collected so far, shared by the threads.
#[derive(Default)]
struct Found {
    homes: Vec<Home>,
    seen: HashSet<String>,
    by_kind: HashMap<Kind, usize>,
    by_city: HashMap<&'static str, usize>,
}

/// The same for two ads of one home.
pub fn twin(city: &str, price: u32, area: u32, rooms: u32) -> String {
    format!("{city}/{price}/{area}/{rooms}")
}

impl Found {
    /// Adds the home unless it is already there: the same one is often posted
    /// on both sites, or twice on one.
    fn add(&mut self, home: Home, kind: Kind, city: &'static City) -> bool {
        let twin = twin(city.key, home.price, home.usable_area, home.rooms);
        let id = home.storia_id.clone().unwrap_or_else(|| home.url.clone());
        if [&twin, &id, &home.url]
            .iter()
            .any(|k| self.seen.contains(*k))
        {
            return false;
        }
        self.seen.extend([twin, id]);
        *self.by_kind.entry(kind).or_default() += 1;
        *self.by_city.entry(city.key).or_default() += 1;
        self.homes.push(home);
        true
    }
}

fn collect_homes(http: &Http, args: &Args, mode: Mode, rate: &Rate, kept: &[Value]) -> Vec<Home> {
    let mut sources: Vec<_> = args
        .sources
        .iter()
        .copied()
        .filter(|s| *s != Source::Imobiliare)
        .collect();
    sources.dedup();
    let mut buckets: Vec<Vec<Bucket>> = sources
        .iter()
        .map(|&source| {
            let pairs = args
                .cities
                .iter()
                .flat_map(|&city| args.types.iter().map(move |&kind| (city, kind)));
            pairs
                .map(|(city, kind)| Bucket {
                    source,
                    city,
                    kind,
                    page: 0,
                    queue: VecDeque::new(),
                    done: false,
                    taken: 0,
                })
                .collect()
        })
        .collect();
    let found = Mutex::new(Found {
        seen: kept.iter().flat_map(store::keys).collect(),
        ..Default::default()
    });

    // Each site gets an equal share and its own thread...
    std::thread::scope(|s| {
        for (i, own) in buckets.iter_mut().enumerate() {
            let share = args.limit / sources.len() + usize::from(i < args.limit % sources.len());
            let found = &found;
            s.spawn(move || fill(http, args, mode, own, share, found, rate));
        }
    });
    // ...and if one falls short, the others make up for it.
    for own in &mut buckets {
        let missing = args.limit - found.lock().unwrap().homes.len();
        fill(http, args, mode, own, missing, &found, rate);
    }
    found.into_inner().unwrap().homes
}

/// Adds up to `wanted` homes, each from the type and city with the fewest so far.
fn fill(
    http: &Http,
    args: &Args,
    mode: Mode,
    buckets: &mut [Bucket],
    wanted: usize,
    found: &Mutex<Found>,
    rate: &Rate,
) {
    let mut added = 0;
    while added < wanted {
        let next = {
            let found = found.lock().unwrap();
            buckets.iter_mut().filter(|b| !b.done).min_by_key(|b| {
                let kind = found.by_kind.get(&b.kind).copied().unwrap_or(0) * args.types.len();
                let city = found.by_city.get(b.city.key).copied().unwrap_or(0) * args.cities.len();
                (kind + city, b.taken)
            })
        };
        let Some(b) = next else { return };

        match next_home(http, args, mode, b, rate) {
            Ok(Some(home)) => {
                let mut found = found.lock().unwrap();
                if found.add(home, b.kind, b.city) {
                    added += 1;
                    b.taken += 1;
                    if found.homes.len().is_multiple_of(10) {
                        eprintln!("{} of {} listings", found.homes.len(), args.limit);
                    }
                }
            }
            Ok(None) => {}
            Err(e) => {
                b.done = true;
                if e.is::<Blocked>() {
                    eprintln!(
                        "warning: {:?}: {e}; not using this site any further",
                        b.source
                    );
                    buckets.iter_mut().for_each(|b| b.done = true);
                    return;
                }
                eprintln!(
                    "warning: {:?}, {:?}, {}: {e:#}",
                    b.source, b.kind, b.city.key
                );
            }
        }
    }
}

/// One step through a bucket. `None`: this candidate did not qualify, or a new
/// page was loaded; call again unless the bucket is done.
fn next_home(
    http: &Http,
    args: &Args,
    mode: Mode,
    b: &mut Bucket,
    rate: &Rate,
) -> Result<Option<Home>> {
    let Some(candidate) = b.queue.pop_front() else {
        b.page += 1;
        if b.page > args.max_pages {
            b.done = true;
            return Ok(None);
        }
        b.queue = match b.source {
            Source::Storia => storia::search(http, b.city, b.kind, b.page, mode, args)?
                .into_iter()
                .map(Candidate::Storia)
                .collect(),
            Source::Olx => olx::search(http, b.city, b.kind, b.page, mode, args)?
                .into_iter()
                .map(|h| Candidate::Olx(Box::new(h)))
                .collect(),
            Source::Imobiliare => unreachable!("imobiliare.ro only provides links"),
        };
        b.done = b.queue.is_empty();
        return Ok(None);
    };

    let (mut home, amount, currency) = match candidate {
        Candidate::Olx(h) => *h,
        Candidate::Storia(hit) => {
            // Don't open listings the search page already rules out.
            let Some((amount, currency)) = &hit.price else {
                return Ok(None);
            };
            let price_ok = rate
                .to_eur(*amount, currency)
                .is_some_and(|p| price_fits(args, mode, p));
            if !price_ok
                || hit
                    .area
                    .is_some_and(|a| !within(a.round() as u32, args.min_area, args.max_area))
            {
                return Ok(None);
            }
            match storia::listing(http, &hit, b.city, b.kind, mode) {
                Ok(Some(h)) => h,
                Ok(None) => return Ok(None),
                Err(e) if e.is::<Blocked>() => return Err(e),
                Err(e) => {
                    eprintln!("warning: skipped one Storia listing: {e:#}");
                    return Ok(None);
                }
            }
        }
    };
    let Some(price) = rate.to_eur(amount, &currency) else {
        return Ok(None);
    };
    home.price = price;
    home.advertised_price = amount.round() as u32;

    let per_m2 = mode.plausible_price_per_m2();
    let ok = price_fits(args, mode, price)
        && within(home.rooms, args.min_rooms, args.max_rooms)
        && within(home.usable_area, args.min_area, args.max_area)
        && (10..=2000).contains(&home.usable_area)
        && (per_m2.start() * home.usable_area..=per_m2.end() * home.usable_area).contains(&price)
        && home.photos.len() >= args.min_photos
        && !home.description.is_empty()
        && !text::is_misfiled(&home.ad_title, b.kind)
        // A home for sale may well mention short stays, as an investment.
        && (mode == Mode::Sale
            || !(text::is_short_stay(&home.ad_title)
                || text::is_short_stay(&home.description)
                || text::is_for_sale(&home.description)));
    if !ok {
        return Ok(None);
    }
    text::fill_from_text(&mut home);
    home.photos.truncate(args.max_photos);
    if b.kind == Kind::Casa {
        home.levels = home.floor.take();
    }
    Ok(Some(home))
}

/// Neighbourhood names per city, as the sites spell them.
type Areas = HashMap<String, HashSet<String>>;

/// The last touches, once the neighbourhoods of every city are known.
fn finish(homes: &mut [Home], mut areas: Areas, args: &Args) {
    for h in homes.iter() {
        if let Some(a) = &h.area {
            areas.entry(h.city.clone()).or_default().insert(a.clone());
        }
    }
    for h in homes {
        // On OLX the district is at best a sector of Bucharest.
        if h.area.as_deref().is_none_or(|a| a.starts_with("Sector")) {
            let known = areas
                .get(&h.city)
                .into_iter()
                .flatten()
                .filter(|a| !a.starts_with("Sector"));
            h.area = text::find_area(&h.ad_title, &h.description, known).or(h.area.take());
        }
        let place = h
            .area
            .as_deref()
            .map(|a| format!("-{}", text::slug(a)))
            .unwrap_or_default();
        h.id = format!("{}{place}-{}cam-{}", text::slug(&h.city), h.rooms, h.id);
        if args.hide_prices {
            let amounts = [h.price, h.advertised_price];
            h.description = text::redact(&h.description, &amounts);
        }
    }
}

fn price_fits(args: &Args, mode: Mode, price: u32) -> bool {
    mode.plausible_price().contains(&price) && within(price, args.min_price, args.max_price)
}

fn within(n: u32, min: Option<u32>, max: Option<u32>) -> bool {
    min.is_none_or(|m| n >= m) && max.is_none_or(|m| n <= m)
}

/// Too vague to tell a player where the home is, or common words in any ad.
const VAGUE_AREAS: &[&str] = &[
    "Central",
    "Ultracentral",
    "Semicentral",
    "Periferie",
    "Nord",
    "Vest",
    "Exterior",
];

fn collect_links(http: &Http, args: &Args, mode: Mode) -> (Vec<Link>, Areas) {
    let mut areas = Areas::new();
    if !args.sources.contains(&Source::Imobiliare) || args.links_limit == 0 {
        return (vec![], areas);
    }
    if args.min_price.is_some() || args.max_price.is_some() {
        eprintln!(
            "note: imobiliare.ro links have no price, so the price filters don't apply to them"
        );
    }
    let mut groups: Vec<VecDeque<Link>> = vec![];
    for city in &args.cities {
        let found = match imobiliare::links(http, city, mode) {
            Ok(l) => l,
            Err(e) => {
                eprintln!("warning: Imobiliare, {}: {e:#}", city.key);
                if e.is::<Blocked>() {
                    break;
                }
                continue;
            }
        };
        let mut uses: HashMap<&String, usize> = HashMap::new();
        for area in found.iter().filter_map(|l| l.area.as_ref()) {
            *uses.entry(area).or_default() += 1;
        }
        let names = uses
            .into_iter()
            .filter(|(a, n)| *n >= 3 && a.len() >= 4 && !VAGUE_AREAS.contains(&a.as_str()));
        areas.insert(city.name.into(), names.map(|(a, _)| a.clone()).collect());

        for &kind in &args.types {
            groups.push(
                found
                    .iter()
                    .filter(|l| l.kind == kind)
                    // Keep links whose rooms or area the address doesn't say.
                    .filter(|l| {
                        l.rooms
                            .is_none_or(|r| within(r, args.min_rooms, args.max_rooms))
                    })
                    .filter(|l| {
                        l.usable_area
                            .is_none_or(|a| within(a, args.min_area, args.max_area))
                    })
                    .take(args.links_limit)
                    .cloned()
                    .collect(),
            );
        }
    }
    let mut links = vec![];
    while links.len() < args.links_limit && groups.iter().any(|g| !g.is_empty()) {
        for g in &mut groups {
            links.extend(g.pop_front());
        }
    }
    links.truncate(args.links_limit);
    (links, areas)
}

fn download_photos(http: &Http, homes: &mut [Home], public: &Path) -> Result<()> {
    let dir = public.join(store::PHOTOS);
    fs::create_dir_all(&dir)?;
    eprintln!("downloading photos...");
    let failed = std::sync::atomic::AtomicUsize::new(0);
    let chunk = homes.len().div_ceil(4).max(1);
    std::thread::scope(|s| {
        for part in homes.chunks_mut(chunk) {
            s.spawn(|| {
                for home in part {
                    for (i, photo) in home.photos.iter_mut().enumerate() {
                        let saved = http.image(photo).and_then(|(bytes, ext)| {
                            let name = format!("{}-{}.{ext}", home.id, i + 1);
                            fs::write(dir.join(&name), bytes)?;
                            Ok(name)
                        });
                        match saved {
                            Ok(name) => *photo = format!("{}/{name}", store::PHOTOS),
                            Err(_) => {
                                failed.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                            }
                        }
                    }
                }
            });
        }
    });
    match failed.into_inner() {
        0 => {}
        n => eprintln!("warning: {n} photos could not be saved; their web address was kept"),
    }
    Ok(())
}

fn summary(homes: &[Home], links: &[Link], mode: Mode) {
    let line = |label: &str, keys: Vec<String>| {
        let mut n = BTreeMap::new();
        for k in keys {
            *n.entry(k).or_insert(0) += 1;
        }
        let parts: Vec<_> = n.iter().map(|(k, v)| format!("{k} {v}")).collect();
        println!("  {label}: {}", parts.join(", "));
    };
    if !homes.is_empty() {
        println!("full listings:");
        line(
            "site",
            homes
                .iter()
                .map(|h| h.source.split(',').next().unwrap_or_default().into())
                .collect(),
        );
        line(
            "type",
            homes
                .iter()
                .filter_map(|h| h.kind)
                .map(|k| format!("{k:?}"))
                .collect(),
        );
        line("city", homes.iter().map(|h| h.city.clone()).collect());
        let (min, max) = homes
            .iter()
            .fold((u32::MAX, 0), |(a, b), h| (a.min(h.price), b.max(h.price)));
        println!(
            "  price: {min} to {max} EUR{}",
            if mode == Mode::Rent { " per month" } else { "" }
        );
    }
    if !links.is_empty() {
        println!("imobiliare.ro links (no price):");
        line(
            "type",
            links.iter().map(|l| format!("{:?}", l.kind)).collect(),
        );
        line("city", links.iter().map(|l| l.city.clone()).collect());
    }
}
