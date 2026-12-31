//! Points for a round. The same sums, in the same order, as the JavaScript version had
//! (`tests/scoring.rs` compares them), so scores didn't change when the game moved to the server.

pub const EXACT: u32 = 50;
pub const CLOSEST: u32 = 25;
const FAST: [u32; 2] = [20, 10];

/// Money is kept in whole bani or euro cents.
pub fn to_cents(value: f64) -> i64 {
    (value * 100.0).round() as i64
}
pub fn from_cents(cents: i64) -> f64 {
    cents as f64 / 100.0
}

#[derive(Debug, Clone)]
pub struct Entry {
    pub id: String,
    pub cents: i64,
    /// when this price was sent; none if the host typed it
    pub at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub id: String,
    pub cents: i64,
    pub points: u32,
    pub fast: u32,
    pub exact: bool,
}

/// 100 points for the right price, less the further away, never below 0.
pub fn closeness(guess: f64, price: f64) -> u32 {
    (100.0 * (1.0 - (guess - price).abs() / price))
        .round()
        .max(0.0) as u32
}

/// The rows, best guess first. `closest_bonus` is off when there is nobody to compare with.
pub fn score(entries: &[Entry], price_cents: i64, closest_bonus: bool) -> Vec<Row> {
    let price = from_cents(price_cents);
    let error = |cents: i64| (from_cents(cents) - price).abs();
    let best = entries
        .iter()
        .map(|e| error(e.cents))
        .fold(f64::INFINITY, f64::min);
    let mut rows: Vec<(Row, i64)> = entries
        .iter()
        .map(|e| {
            let exact = error(e.cents) / price <= 0.02;
            let mut points = closeness(from_cents(e.cents), price);
            if exact {
                points += EXACT;
            }
            if closest_bonus && error(e.cents) == best {
                points += CLOSEST;
            }
            let fast = speed_bonus(entries, e);
            let row = Row {
                id: e.id.clone(),
                cents: e.cents,
                points: points + fast,
                fast,
                exact,
            };
            (row, e.at.unwrap_or(i64::MAX))
        })
        .collect();
    rows.sort_by(|(a, a_at), (b, b_at)| {
        error(a.cents)
            .total_cmp(&error(b.cents))
            .then(b.fast.cmp(&a.fast))
            .then(a_at.cmp(b_at))
    });
    rows.into_iter().map(|(row, _)| row).collect()
}

/// Among players with the same price, the fastest gets +20 and the second +10.
/// Guesses typed by the host have no time, so they can't win it.
fn speed_bonus(entries: &[Entry], entry: &Entry) -> u32 {
    let same: Vec<&Entry> = entries.iter().filter(|e| e.cents == entry.cents).collect();
    if same.len() < 2 || entry.at.is_none() {
        return 0;
    }
    let mut timed: Vec<&Entry> = same.into_iter().filter(|e| e.at.is_some()).collect();
    timed.sort_by_key(|e| e.at);
    let place = timed.iter().position(|e| e.id == entry.id);
    place.and_then(|p| FAST.get(p)).copied().unwrap_or(0)
}

/// The average of all guesses and how close it was, as the team's guess.
/// Takes the sorted rows: adding in another order can round differently.
pub fn team(rows: &[Row], price_cents: i64) -> Option<(i64, u32)> {
    if rows.is_empty() {
        return None;
    }
    let sum = rows.iter().fold(0.0, |t, r| t + from_cents(r.cents));
    let average = to_cents(sum / rows.len() as f64);
    Some((
        average,
        closeness(from_cents(average), from_cents(price_cents)),
    ))
}
