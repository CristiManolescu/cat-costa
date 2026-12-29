//! One game, from the lobby to the final standings. `now` is always the time in milliseconds,
//! given by the caller, so nothing here depends on a clock.

use crate::Random;
use crate::catalog::Catalog;
use crate::protocol::*;
use crate::scoring::{self, Entry, Row, to_cents};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// After a reveal, the next round starts by itself.
pub const AUTO_NEXT: i64 = 15_000;
/// A phone that lost its connection stays in the game this long, so a reload changes nothing.
pub const AWAY: i64 = 25_000;
/// A short pause between the last answer and the reveal.
const ALL_ANSWERED: i64 = 900;
/// A game nobody touches is deleted.
pub const KEEP: i64 = 6 * 3600 * 1000;
/// Players at the same time, and in total over one game (people who came and left).
pub const MAX_PLAYERS: usize = 50;
const MAX_KNOWN: usize = 300;
const NAME: usize = 16;
const TIMERS: [u32; 7] = [0, 20, 30, 45, 60, 90, 120];

#[derive(Serialize, Deserialize)]
pub struct Player {
    pub id: String,
    pub name: String,
    /// proves who this is; none for a player without a phone
    token: Option<String>,
    connected: bool,
    /// lost the connection at this time
    away_since: Option<i64>,
}

impl Player {
    pub fn manual(&self) -> bool {
        self.token.is_none()
    }
    /// Still counted as playing.
    pub fn present(&self) -> bool {
        self.manual() || self.connected || self.away_since.is_some()
    }
}

#[derive(Serialize, Deserialize)]
pub struct Guess {
    pub id: String,
    pub cents: i64,
    pub at: Option<i64>,
}

#[derive(Serialize, Deserialize)]
pub struct Points {
    pub id: String,
    pub name: String,
    pub score: u32,
}

#[derive(Serialize, Deserialize)]
pub struct Outcome {
    pub rows: Vec<Outrow>,
    pub team: Option<(i64, u32)>,
}

#[derive(Serialize, Deserialize)]
pub struct Outrow {
    pub id: String,
    pub name: String,
    pub cents: i64,
    pub points: u32,
    pub fast: u32,
    pub exact: bool,
}

/// One finished round of a solo game.
#[derive(Serialize, Deserialize)]
pub struct Past {
    pub items: Vec<String>,
    pub cents: Option<i64>,
    pub points: u32,
}

/// For the games counter. Solo games and games started without players aren't counted.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Event {
    Started { players: u32 },
    Finished,
}

/// Who sent a message.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Sender {
    pub host: bool,
    pub player: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Game {
    pub code: String,
    host_token: String,
    pub screen: Screen,
    pub settings: Settings,
    pub locked: bool,
    pub phase: Phase,
    pub game: u32,
    /// from 1
    pub round: u32,
    pub deck: Vec<Vec<String>>,
    pub players: Vec<Player>,
    /// the host's own player, when the host also plays
    host_player: Option<String>,
    host_connected: bool,
    /// tokens of players the host removed
    removed: Vec<String>,
    pub guesses: Vec<Guess>,
    pub ends_at: Option<i64>,
    pub next_at: Option<i64>,
    reveal_at: Option<i64>,
    pub outcome: Option<Outcome>,
    pub scores: Vec<Points>,
    pub team: (u32, u32),
    pub history: Vec<Past>,
    counted: bool,
    touched_at: i64,
    #[serde(skip)]
    events: Vec<Event>,
}

impl Game {
    pub fn new(
        code: String,
        create: CreateGame,
        catalog: &Catalog,
        random: &mut impl Random,
        now: i64,
    ) -> Self {
        let mut game = Self {
            code,
            host_token: random.token(),
            screen: create.screen,
            settings: Settings::default(),
            locked: false,
            phase: Phase::Lobby,
            game: 1,
            round: 0,
            deck: Vec::new(),
            players: Vec::new(),
            host_player: None,
            host_connected: false,
            removed: Vec::new(),
            guesses: Vec::new(),
            ends_at: None,
            next_at: None,
            reveal_at: None,
            outcome: None,
            scores: Vec::new(),
            team: (0, 0),
            history: Vec::new(),
            counted: false,
            touched_at: now,
            events: Vec::new(),
        };
        if game.solo() {
            game.settings.rounds = 5;
        }
        if let Some(settings) = create.settings {
            game.change_settings(settings, catalog);
        }
        if game.screen != Screen::Tv {
            let id = format!("p{}", random.letters(8));
            game.players.push(Player {
                id: id.clone(),
                name: clean_name(create.name.as_deref().unwrap_or("")),
                token: Some(random.token()),
                connected: false,
                away_since: Some(now),
            });
            game.host_player = Some(id);
        }
        game
    }

    pub fn host_token(&self) -> &str {
        &self.host_token
    }
    pub fn solo(&self) -> bool {
        self.screen == Screen::Solo
    }
    pub fn expired(&self, now: i64) -> bool {
        now >= self.touched_at + KEEP
    }
    pub fn currency(&self) -> Currency {
        match self.settings.category {
            Category::Home if self.settings.deal == Deal::Rent => Currency::Rent,
            Category::Home => Currency::Eur,
            _ => Currency::Lei,
        }
    }
    pub fn take_events(&mut self) -> Vec<Event> {
        std::mem::take(&mut self.events)
    }
    pub fn present(&self) -> impl Iterator<Item = &Player> {
        self.players.iter().filter(|p| p.present())
    }
    pub fn player(&self, id: &str) -> Option<&Player> {
        self.players.iter().find(|p| p.id == id)
    }
    /// The products of the current round.
    pub fn items(&self) -> &[String] {
        let at = (self.round as usize).checked_sub(1);
        at.and_then(|i| self.deck.get(i)).map_or(&[], Vec::as_slice)
    }
    pub fn price(&self, items: &[String], catalog: &Catalog) -> i64 {
        items
            .iter()
            .filter_map(|id| catalog.get(id))
            .map(|p| p.cents)
            .sum()
    }

    // ---------- coming and going ----------

    pub fn join_host(&mut self, token: &str, now: i64) -> Result<Sender, ErrorCode> {
        if token != self.host_token {
            return Err(ErrorCode::NotFound);
        }
        self.touched_at = now;
        self.host_connected = true;
        if let Some(id) = self.host_player.clone() {
            self.set_connected(&id, true, now);
        }
        Ok(Sender {
            host: true,
            player: self.host_player.clone(),
        })
    }

    /// A new player, or one who comes back with the token from before. Returns the token to keep.
    pub fn join(
        &mut self,
        name: &str,
        token: Option<&str>,
        random: &mut impl Random,
        now: i64,
    ) -> Result<(Sender, String), ErrorCode> {
        if self.solo() {
            return Err(ErrorCode::NotFound);
        }
        if let Some(token) = token {
            if self.removed.iter().any(|t| t == token) {
                return Err(ErrorCode::Removed);
            }
            let known = self
                .players
                .iter()
                .position(|p| p.token.as_deref() == Some(token));
            if let Some(i) = known {
                if !self.players[i].present() && self.present().count() >= MAX_PLAYERS {
                    return Err(ErrorCode::Full);
                }
                self.touched_at = now;
                let id = self.players[i].id.clone();
                let name = self.free_name(name, Some(&id));
                self.players[i].name.clone_from(&name);
                if let Some(s) = self.scores.iter_mut().find(|s| s.id == id) {
                    s.name = name;
                }
                self.set_connected(&id, true, now);
                return Ok((
                    Sender {
                        host: false,
                        player: Some(id),
                    },
                    token.to_owned(),
                ));
            }
        }
        if self.locked {
            return Err(ErrorCode::Locked);
        }
        if self.present().count() >= MAX_PLAYERS {
            return Err(ErrorCode::Full);
        }
        self.forget_the_gone();
        if self.players.len() >= MAX_KNOWN {
            return Err(ErrorCode::Full);
        }
        self.touched_at = now;
        let (id, token) = (format!("p{}", random.letters(8)), random.token());
        self.players.push(Player {
            id: id.clone(),
            name: self.free_name(name, None),
            token: Some(token.clone()),
            connected: true,
            away_since: None,
        });
        Ok((
            Sender {
                host: false,
                player: Some(id),
            },
            token,
        ))
    }

    /// Someone's last connection closed. On purpose = they pressed "back".
    pub fn disconnect(&mut self, who: &Sender, on_purpose: bool, now: i64) {
        if who.host {
            self.host_connected = false;
        }
        if let Some(id) = &who.player {
            self.set_connected(id, false, now);
            if on_purpose && let Some(p) = self.players.iter_mut().find(|p| p.id == *id) {
                p.away_since = None;
            }
        }
    }

    /// After the server restarted: only these are really connected.
    pub fn reconnect_all(&mut self, connected: &[Sender], now: i64) {
        self.host_connected = connected.iter().any(|s| s.host);
        let ids: HashSet<&String> = connected.iter().filter_map(|s| s.player.as_ref()).collect();
        for p in self.players.iter_mut() {
            let here = ids.contains(&p.id);
            if p.connected && !here {
                p.away_since = Some(now);
            }
            p.connected = here && !p.manual();
        }
    }

    fn set_connected(&mut self, id: &str, connected: bool, now: i64) {
        if let Some(p) = self.players.iter_mut().find(|p| p.id == id) {
            if connected {
                p.away_since = None;
            } else if p.connected {
                p.away_since = Some(now);
            }
            p.connected = connected;
        }
    }

    /// Players who left without any points don't have to be remembered forever.
    fn forget_the_gone(&mut self) {
        if self.players.len() < MAX_KNOWN {
            return;
        }
        let scores = &self.scores;
        let host = &self.host_player;
        self.players.retain(|p| {
            p.present() || host.as_ref() == Some(&p.id) || scores.iter().any(|s| s.id == p.id)
        });
    }

    /// If the name is taken, the one who came later gets a number after it.
    fn free_name(&self, name: &str, except: Option<&str>) -> String {
        let name = clean_name(name);
        let taken: HashSet<String> = self
            .present()
            .filter(|p| Some(p.id.as_str()) != except)
            .map(|p| p.name.to_lowercase())
            .collect();
        if !taken.contains(&name.to_lowercase()) {
            return name;
        }
        let short: String = name.chars().take(NAME - 5).collect();
        (2..)
            .map(|i| format!("{short} ({i})"))
            .find(|n| !taken.contains(&n.to_lowercase()))
            .unwrap_or(name)
    }

    // ---------- messages ----------

    /// Does what a message asks, if its sender may ask it. Returns the players who were removed.
    pub fn handle(
        &mut self,
        from: &Sender,
        message: ClientMessage,
        catalog: &Catalog,
        random: &mut impl Random,
        now: i64,
    ) -> Vec<String> {
        // a guess or a button press that arrives after the time is up comes too late
        self.tick(catalog, now);
        self.touched_at = now;
        let mut removed = Vec::new();
        match message {
            ClientMessage::Guess { game, round, value } => {
                if let Some(id) = from.player.clone()
                    && self.guessing(game, round)
                {
                    self.guess(id, Some(value), Some(now));
                }
            }
            _ if !from.host => {}
            ClientMessage::Settings { settings } if self.phase == Phase::Lobby => {
                self.change_settings(settings, catalog)
            }
            ClientMessage::Start { seen } if matches!(self.phase, Phase::Lobby | Phase::Final) => {
                self.start(&seen, catalog, random, now)
            }
            ClientMessage::Reveal { game, round } if self.guessing(game, round) => {
                self.reveal(catalog, now)
            }
            ClientMessage::Next { game, round }
                if self.phase == Phase::Reveal && self.is_now(game, round) =>
            {
                self.next_round(now)
            }
            ClientMessage::Lobby if self.phase == Phase::Final => {
                self.phase = Phase::Lobby;
                self.game += 1;
            }
            ClientMessage::AddManual { name }
                if self.screen == Screen::Tv && self.present().count() < MAX_PLAYERS =>
            {
                let id = format!("m{}", random.letters(8));
                let name = self.free_name(&name, None);
                if self.phase != Phase::Lobby {
                    self.scores.push(Points {
                        id: id.clone(),
                        name: name.clone(),
                        score: 0,
                    });
                }
                self.players.push(Player {
                    id,
                    name,
                    token: None,
                    connected: false,
                    away_since: None,
                });
            }
            ClientMessage::ManualGuess {
                game,
                round,
                id,
                value,
            } if self.guessing(game, round) && self.player(&id).is_some_and(Player::manual) => {
                self.guess(id, value, None)
            }
            ClientMessage::Remove { id } if self.host_player.as_ref() != Some(&id) => {
                if let Some(i) = self.players.iter().position(|p| p.id == id) {
                    if let Some(token) = self.players.remove(i).token {
                        self.removed.push(token);
                    }
                    self.guesses.retain(|g| g.id != id);
                    self.scores.retain(|s| s.id != id);
                    removed.push(id);
                }
            }
            ClientMessage::Lock { locked } => self.locked = locked,
            _ => {}
        }
        self.tick(catalog, now);
        removed
    }

    fn is_now(&self, game: u32, round: u32) -> bool {
        self.game == game && self.round == round
    }
    fn guessing(&self, game: u32, round: u32) -> bool {
        self.phase == Phase::Guess && self.is_now(game, round)
    }

    fn guess(&mut self, id: String, value: Option<f64>, at: Option<i64>) {
        let max = match self.currency() {
            Currency::Eur | Currency::Rent => 1e8,
            Currency::Lei => 100_000.0,
        };
        let old = self.guesses.iter().position(|g| g.id == id);
        let Some(value) = value else {
            if let Some(i) = old {
                self.guesses.remove(i);
            }
            return;
        };
        if !(0.01..max).contains(&value) {
            return;
        }
        let cents = to_cents(value);
        match old {
            // sending the same price again keeps the time of the first one
            Some(i) if self.guesses[i].cents == cents => {}
            Some(i) => {
                self.guesses[i].cents = cents;
                self.guesses[i].at = at;
            }
            None => self.guesses.push(Guess { id, cents, at }),
        }
    }

    fn change_settings(&mut self, mut new: Settings, catalog: &Catalog) {
        let rounds: &[u32] = if self.solo() {
            &[5, 10]
        } else {
            &[5, 10, 15, 20, 30]
        };
        let old = &self.settings;
        if !rounds.contains(&new.rounds) {
            new.rounds = old.rounds;
        }
        if !TIMERS.contains(&new.timer) {
            new.timer = old.timer;
        }
        if new.category != Category::Super {
            new.mode = Mode::Single;
        }
        if catalog.homes(Deal::Rent).next().is_none() {
            new.deal = Deal::Buy;
        }
        // a property or a basket takes longer to look at
        if new.category == Category::Home && old.category != Category::Home && new.timer > 0 {
            new.timer = new.timer.max(90);
        }
        if new.mode == Mode::Basket && old.mode != Mode::Basket && new.timer > 0 {
            new.timer = new.timer.max(45);
        }
        let all = catalog.chains();
        if new.category == Category::Fast {
            new.chains = all
                .iter()
                .filter(|c| new.chains.contains(c))
                .cloned()
                .collect();
        }
        if new.category != Category::Fast || new.chains.len() == all.len() {
            new.chains.clear();
        }
        self.settings = new;
    }

    // ---------- the game ----------

    fn start(&mut self, seen: &[String], catalog: &Catalog, random: &mut impl Random, now: i64) {
        self.deck = deal(&self.settings, seen, catalog, random);
        self.scores = self
            .present()
            .map(|p| Points {
                id: p.id.clone(),
                name: p.name.clone(),
                score: 0,
            })
            .collect();
        self.team = (0, 0);
        self.history.clear();
        self.game += 1;
        self.round = 0;
        let players = self.scores.len() as u32;
        self.counted = !self.solo() && players > 0;
        if self.counted {
            self.events.push(Event::Started { players });
        }
        self.next_round(now);
    }

    fn next_round(&mut self, now: i64) {
        self.guesses.clear();
        self.outcome = None;
        self.next_at = None;
        self.reveal_at = None;
        self.ends_at = None;
        if self.round as usize >= self.deck.len() {
            self.phase = Phase::Final;
            if std::mem::take(&mut self.counted) {
                self.events.push(Event::Finished);
            }
            return;
        }
        self.round += 1;
        self.phase = Phase::Guess;
        if self.settings.timer > 0 {
            self.ends_at = Some(now + i64::from(self.settings.timer) * 1000);
        }
    }

    fn reveal(&mut self, catalog: &Catalog, now: i64) {
        let entries: Vec<Entry> = self
            .guesses
            .iter()
            .map(|g| Entry {
                id: g.id.clone(),
                cents: g.cents,
                at: g.at,
            })
            .collect();
        let price = self.price(self.items(), catalog);
        let rows = scoring::score(&entries, price, !self.solo());
        let team = scoring::team(&rows, price);
        if let Some((_, points)) = team {
            self.team.0 += points;
            self.team.1 += 1;
        }
        if self.solo() {
            let row = rows.first();
            self.history.push(Past {
                items: self.items().to_vec(),
                cents: row.map(|r| r.cents),
                points: row.map_or(0, |r| r.points),
            });
        }
        let rows = rows.into_iter().map(|r| self.add_points(r)).collect();
        self.outcome = Some(Outcome { rows, team });
        self.phase = Phase::Reveal;
        self.ends_at = None;
        self.reveal_at = None;
        // alone, you go on when you want
        self.next_at = (!self.solo()).then_some(now + AUTO_NEXT);
    }

    fn add_points(&mut self, r: Row) -> Outrow {
        let name = self
            .player(&r.id)
            .map_or_else(|| "Jucător".to_owned(), |p| p.name.clone());
        match self.scores.iter_mut().find(|s| s.id == r.id) {
            Some(s) => {
                s.score += r.points;
                s.name.clone_from(&name);
            }
            // joined after the start
            None => self.scores.push(Points {
                id: r.id.clone(),
                name: name.clone(),
                score: r.points,
            }),
        }
        Outrow {
            id: r.id,
            name,
            cents: r.cents,
            points: r.points,
            fast: r.fast,
            exact: r.exact,
        }
    }

    /// Everyone with a phone has answered, and there is nobody whose guess the host still has to type.
    fn all_answered(&self) -> bool {
        let mut phones = self.present().peekable();
        phones.peek().is_some()
            && phones.all(|p| !p.manual() && self.guesses.iter().any(|g| g.id == p.id))
    }

    fn anyone_here(&self) -> bool {
        self.host_connected || self.players.iter().any(|p| p.connected)
    }

    // ---------- time ----------

    /// Does everything that is due by now. Returns whether something changed.
    pub fn tick(&mut self, catalog: &Catalog, now: i64) -> bool {
        let mut changed = false;
        for p in self.players.iter_mut() {
            if p.away_since.is_some_and(|t| now >= t + AWAY) {
                p.away_since = None;
                changed = true;
            }
        }
        if self.phase == Phase::Guess {
            if !self.all_answered() {
                self.reveal_at = None;
            } else if self.reveal_at.is_none() {
                self.reveal_at = Some(if self.solo() { now } else { now + ALL_ANSWERED });
            }
            let due = [self.ends_at, self.reveal_at].into_iter().flatten().min();
            if due.is_some_and(|t| now >= t) {
                self.reveal(catalog, now);
                changed = true;
            }
        } else if self.phase == Phase::Reveal
            && self.next_at.is_some_and(|t| now >= t)
            && self.anyone_here()
        {
            self.next_round(now);
            changed = true;
        }
        changed
    }

    /// When `tick` has something to do next.
    pub fn next_wake(&self) -> i64 {
        let away = self
            .players
            .iter()
            .filter_map(|p| p.away_since)
            .map(|t| t + AWAY);
        // if everybody left, the game waits for someone to come back
        let next = self.next_at.filter(|_| self.anyone_here());
        away.chain([self.ends_at, self.reveal_at, next].into_iter().flatten())
            .fold(self.touched_at + KEEP, i64::min)
    }
}

/// No invisible or text-direction characters, which could make one name look like another.
fn clean_name(name: &str) -> String {
    let visible: String = name
        .chars()
        .filter(|c| {
            !c.is_control()
                && !matches!(c, '\u{ad}' | '\u{61c}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
        })
        .collect();
    let words = visible.split_whitespace().collect::<Vec<_>>().join(" ");
    let short: String = words.chars().take(NAME).collect();
    if short.is_empty() {
        "Jucător".to_owned()
    } else {
        short.trim_end().to_owned()
    }
}

// ---------- choosing the products ----------

/// The products of every round. A small category may give fewer rounds than asked for.
fn deal(
    settings: &Settings,
    seen: &[String],
    catalog: &Catalog,
    random: &mut impl Random,
) -> Vec<Vec<String>> {
    let pool: Vec<&str> = catalog
        .category(settings.category)
        .filter(|p| p.category != Category::Home || p.deal == settings.deal)
        .filter(|p| settings.chains.is_empty() || settings.chains.contains(&p.store))
        .map(|p| p.id.as_str())
        .collect();
    let rounds = settings.rounds as usize;
    if settings.mode == Mode::Single {
        return draw_order(&pool, rounds, seen, random)
            .into_iter()
            .take(rounds)
            .map(|id| vec![id.to_owned()])
            .collect();
    }
    // baskets of 4-5 different products; products don't repeat until all were used
    let sizes: Vec<usize> = (0..rounds).map(|_| 4 + random.below(2)).collect();
    let mut bag = draw_order(&pool, sizes.iter().sum(), seen, random).into_iter();
    sizes
        .into_iter()
        .map(|size| {
            let mut basket: Vec<String> = Vec::new();
            while basket.len() < size.min(pool.len()) {
                let Some(id) = bag.next() else {
                    let mut again = pool.clone();
                    random.shuffle(&mut again);
                    bag = again.into_iter();
                    continue;
                };
                if !basket.iter().any(|b| b == id) {
                    basket.push(id.to_owned());
                }
            }
            basket
        })
        .collect()
}

/// Products not shown yet come first, then the seen ones, starting with the half shown longest ago
/// (shuffled, so a second pass doesn't bring them back in the same order).
fn draw_order<'a>(
    pool: &[&'a str],
    need: usize,
    seen: &[String],
    random: &mut impl Random,
) -> Vec<&'a str> {
    let mut fresh: Vec<&str> = pool
        .iter()
        .copied()
        .filter(|id| !seen.iter().any(|s| s == id))
        .collect();
    let mut old: Vec<&str> = seen
        .iter()
        .filter_map(|s| pool.iter().copied().find(|id| id == s))
        .collect();
    let mut unique = HashSet::new();
    old.retain(|id| unique.insert(*id));
    let cut = need
        .saturating_sub(fresh.len())
        .max(old.len().div_ceil(2))
        .min(old.len());
    random.shuffle(&mut fresh);
    let (first, last) = old.split_at_mut(cut);
    random.shuffle(first);
    random.shuffle(last);
    fresh.extend(old);
    fresh
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_cleaned() {
        assert_eq!(clean_name("  Ana\u{202e}  Maria \n"), "Ana Maria");
        assert_eq!(clean_name("\u{200b}"), "Jucător");
        assert_eq!(clean_name("abcdefghijklmnopqrst"), "abcdefghijklmnop");
    }

    struct Zero;
    impl Random for Zero {
        fn next_u32(&mut self) -> u32 {
            0
        }
    }
    const SALE: &str = r#"[{"id":"sale","title":"Casă","city":"Iași","area":"Copou","price":90000,"photos":["https://x.ro/1.jpg"]}]"#;
    const RENT: &str = r#"[{"id":"rent","title":"Garsonieră","city":"Iași","area":"Copou","price":350,"usableArea":35,"photos":["https://x.ro/2.jpg"]}]"#;

    fn home_game(rent: &str, deal: Deal) -> (Game, Catalog, Sender) {
        let catalog = Catalog::parse("[]", "[]", SALE, "[]", rent, "{}").unwrap();
        let create = CreateGame {
            screen: Screen::Solo,
            name: None,
            settings: Some(Settings {
                category: Category::Home,
                deal,
                ..Settings::default()
            }),
        };
        let mut game = Game::new("ABCD".into(), create, &catalog, &mut Zero, 0);
        let token = game.host_token().to_owned();
        let host = game.join_host(&token, 0).unwrap();
        (game, catalog, host)
    }

    #[test]
    fn homes_to_rent_and_for_sale_are_never_mixed() {
        for (deal, id, currency, price) in [
            (Deal::Buy, "sale", Currency::Eur, 90_000.0),
            (Deal::Rent, "rent", Currency::Rent, 350.0),
        ] {
            let (mut game, catalog, host) = home_game(RENT, deal);
            let start = ClientMessage::Start { seen: vec![] };
            game.handle(&host, start, &catalog, &mut Zero, 1);
            let s = game.view(&host, &catalog, 1);
            assert_eq!(
                (s.rounds, s.items[0].id.as_str(), s.currency),
                (1, id, currency)
            );
            assert!(s.reveal.is_none());
            let guess = ClientMessage::Guess {
                game: s.game,
                round: 1,
                value: price,
            };
            game.handle(&host, guess, &catalog, &mut Zero, 2);
            let r = game.view(&host, &catalog, 2).reveal.unwrap();
            assert_eq!((r.price, r.results[0].exact), (price, true));
        }
    }

    #[test]
    fn renting_needs_a_listing() {
        let (game, catalog, host) = home_game("[]", Deal::Rent);
        assert_eq!(game.settings.deal, Deal::Buy);
        assert_eq!(game.view(&host, &catalog, 0).choices.unwrap().rentals, 0);
    }

    #[test]
    fn unseen_products_come_first_then_the_oldest() {
        struct Fixed(u32);
        impl Random for Fixed {
            fn next_u32(&mut self) -> u32 {
                self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                self.0
            }
        }
        let pool = ["a", "b", "c", "d", "e", "f"];
        let seen: Vec<String> = ["c", "a", "e", "b"].map(String::from).to_vec();
        for s in 0..50 {
            let order = draw_order(&pool, 1, &seen, &mut Fixed(s));
            assert_eq!(order.len(), 6);
            assert!(order[..2].iter().all(|x| ["d", "f"].contains(x)));
            assert!(order[2..4].iter().all(|x| ["c", "a"].contains(x)));
        }
    }
}
