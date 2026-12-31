//! `fixtures/scoring.json` holds 400 random rounds with the points the JavaScript version gave
//! (commit 698b807). The server must give exactly the same.

use game::scoring::{Entry, score, team, to_cents};
use serde::Deserialize;

#[derive(Deserialize)]
struct Round {
    price: f64,
    solo: bool,
    guesses: Vec<Guess>,
    rows: Vec<Row>,
    team: Option<Team>,
}
#[derive(Deserialize)]
struct Guess {
    id: String,
    value: f64,
    at: Option<i64>,
}
#[derive(Deserialize)]
struct Row {
    id: String,
    points: u32,
    fast: u32,
    exact: bool,
}
#[derive(Deserialize)]
struct Team {
    avg: f64,
    pts: u32,
}

#[test]
fn same_points_as_the_javascript_version() {
    let rounds: Vec<Round> = serde_json::from_str(include_str!("fixtures/scoring.json")).unwrap();
    assert_eq!(rounds.len(), 400);
    for (i, r) in rounds.iter().enumerate() {
        let entries: Vec<Entry> = (r.guesses.iter())
            .map(|g| Entry {
                id: g.id.clone(),
                cents: to_cents(g.value),
                at: g.at,
            })
            .collect();
        let rows = score(&entries, to_cents(r.price), !r.solo);
        let ours: Vec<_> = (rows.iter())
            .map(|x| (x.id.clone(), x.points, x.fast, x.exact))
            .collect();
        let theirs: Vec<_> = (r.rows.iter())
            .map(|x| (x.id.clone(), x.points, x.fast, x.exact))
            .collect();
        assert_eq!(ours, theirs, "round {i}");
        assert_eq!(
            team(&rows, to_cents(r.price)),
            r.team.as_ref().map(|t| (to_cents(t.avg), t.pts)),
            "team, round {i}"
        );
    }
}
