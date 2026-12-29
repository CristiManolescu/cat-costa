//! What each screen may see. This is the only way out for the catalog, so a price can leave
//! the server only through `reveal` and `history` below.

use crate::catalog::{Catalog, Product};
use crate::engine::{Game, Sender};
use crate::protocol::*;
use crate::scoring::{closeness, from_cents};

impl Game {
    pub fn view(&self, to: &Sender, catalog: &Catalog, now: i64) -> State {
        let left = |t: Option<i64>| t.map(|t| (t - now).max(0) as u32);
        let playing = matches!(self.phase, Phase::Guess | Phase::Reveal);
        let products: Vec<&Product> = if playing {
            self.items()
                .iter()
                .filter_map(|id| catalog.get(id))
                .collect()
        } else {
            Vec::new()
        };
        let home = products.first().and_then(|p| p.home.as_ref());
        let me = to.player.as_deref().and_then(|id| self.player(id));
        // with a TV, the players' names are on the TV
        let sees_players = to.host || self.screen == Screen::Phones;
        State {
            code: self.code.clone(),
            screen: self.screen,
            phase: self.phase,
            game: self.game,
            round: self.round,
            rounds: self.deck.len() as u32,
            currency: self.currency(),
            settings: self.settings.clone(),
            locked: self.locked,
            items: products.iter().map(|p| item(p)).collect(),
            home: (home.filter(|_| self.phase == Phase::Guess)).map(|(details, _)| details.clone()),
            ends_in: left(self.ends_at),
            next_in: left(self.next_at),
            reveal: self.reveal_view(&products),
            scores: self.standings(),
            team_precision: match self.team {
                (_, 0) => 0,
                (points, rounds) => (f64::from(points) / f64::from(rounds)).round() as u32,
            },
            players: if sees_players {
                self.player_list(to.host)
            } else {
                Vec::new()
            },
            you: me.map(|p| You {
                id: p.id.clone(),
                name: p.name.clone(),
                guess: self.guess_of(&p.id),
            }),
            choices: (to.host && self.phase == Phase::Lobby).then(|| Choices {
                chains: catalog.chains(),
                homes: catalog.homes(Deal::Buy).count() as u32,
                example_homes: catalog.example_homes,
                rentals: catalog.homes(Deal::Rent).count() as u32,
            }),
            history: if self.phase == Phase::Final {
                self.past_rounds(catalog)
            } else {
                Vec::new()
            },
        }
    }

    fn guess_of(&self, id: &str) -> Option<f64> {
        let guess = self.guesses.iter().find(|g| g.id == id);
        guess.map(|g| from_cents(g.cents))
    }

    fn reveal_view(&self, products: &[&Product]) -> Option<Reveal> {
        let outcome = self.outcome.as_ref()?;
        let mut sources: Vec<&str> = Vec::new();
        for p in products {
            if !sources.contains(&p.source.as_str()) {
                sources.push(&p.source);
            }
        }
        Some(Reveal {
            price: from_cents(products.iter().map(|p| p.cents).sum()),
            prices: products.iter().map(|p| from_cents(p.cents)).collect(),
            results: (outcome.rows.iter())
                .map(|r| GuessResult {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    guess: from_cents(r.cents),
                    points: r.points,
                    fast: r.fast,
                    exact: r.exact,
                })
                .collect(),
            team: outcome.team.map(|(cents, points)| TeamResult {
                average: from_cents(cents),
                points,
            }),
            source: sources.join("; "),
            home: (products.first())
                .and_then(|p| p.home.as_ref())
                .map(|(_, reveal)| reveal.clone()),
        })
    }

    fn standings(&self) -> Vec<Score> {
        if !matches!(self.phase, Phase::Guess | Phase::Reveal | Phase::Final) {
            return Vec::new();
        }
        let mut scores: Vec<Score> = (self.scores.iter())
            .map(|s| Score {
                id: s.id.clone(),
                name: s.name.clone(),
                score: s.score,
            })
            .collect();
        scores.sort_by_key(|s| std::cmp::Reverse(s.score));
        scores
    }

    fn player_list(&self, host: bool) -> Vec<PlayerInfo> {
        self.present()
            .map(|p| PlayerInfo {
                id: p.id.clone(),
                name: p.name.clone(),
                manual: p.manual(),
                answered: self.guesses.iter().any(|g| g.id == p.id),
                guess: (host && p.manual()).then(|| self.guess_of(&p.id)).flatten(),
            })
            .collect()
    }

    fn past_rounds(&self, catalog: &Catalog) -> Vec<PastRound> {
        (self.history.iter())
            .map(|h| {
                let price = from_cents(self.price(&h.items, catalog));
                let guess = h.cents.map(from_cents);
                PastRound {
                    items: (h.items.iter())
                        .filter_map(|id| catalog.get(id))
                        .map(item)
                        .collect(),
                    price,
                    guess,
                    points: h.points,
                    precision: guess.map_or(0, |g| closeness(g, price)),
                }
            })
            .collect()
    }
}

fn item(p: &Product) -> Item {
    Item {
        id: p.id.clone(),
        name: p.name.clone(),
        size: p.size.clone(),
        store: (p.category == Category::Fast).then(|| p.store.clone()),
        photo: p.photo.clone(),
    }
}
