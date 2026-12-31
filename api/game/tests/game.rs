//! Whole games, played through the same messages the site sends.

use game::Random;
use game::catalog::Catalog;
use game::engine::{AUTO_NEXT, AWAY, Event, Game, KEEP, MAX_PLAYERS, Sender};
use game::protocol::*;

struct Fixed(u32);
impl Random for Fixed {
    fn next_u32(&mut self) -> u32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        self.0 ^ (self.0 >> 15)
    }
}

/// A game with its host connected, and a clock the test moves.
struct Table {
    game: Game,
    catalog: Catalog,
    random: Fixed,
    now: i64,
    host: Sender,
}

impl Table {
    fn new(screen: Screen, settings: Settings) -> Self {
        let catalog = Catalog::load().unwrap();
        let mut random = Fixed(7);
        let create = CreateGame {
            screen,
            name: Some("Gazda".into()),
            settings: Some(settings),
        };
        let mut game = Game::new("ABCD".into(), create, &catalog, &mut random, 0);
        let token = game.host_token().to_owned();
        let host = game.join_host(&token, 0).unwrap();
        Self {
            game,
            catalog,
            random,
            now: 1000,
            host,
        }
    }
    fn join(&mut self, name: &str) -> (Sender, String) {
        self.try_join(name, None).unwrap()
    }
    fn try_join(&mut self, name: &str, token: Option<&str>) -> Result<(Sender, String), ErrorCode> {
        self.game.join(name, token, &mut self.random, self.now)
    }
    fn send(&mut self, from: &Sender, message: ClientMessage) {
        self.game
            .handle(from, message, &self.catalog, &mut self.random, self.now);
    }
    fn host(&mut self, message: ClientMessage) {
        self.send(&self.host.clone(), message);
    }
    fn start(&mut self) {
        self.host(ClientMessage::Start { seen: vec![] });
    }
    fn guess(&mut self, from: &Sender, value: f64) {
        let (game, round) = (self.game.game, self.game.round);
        self.send(from, ClientMessage::Guess { game, round, value });
    }
    fn reveal(&mut self) {
        let (game, round) = (self.game.game, self.game.round);
        self.host(ClientMessage::Reveal { game, round });
    }
    fn next(&mut self) {
        let (game, round) = (self.game.game, self.game.round);
        self.host(ClientMessage::Next { game, round });
    }
    fn wait(&mut self, ms: i64) {
        self.now += ms;
        self.game.tick(&self.catalog, self.now);
    }
    fn see(&self, who: &Sender) -> State {
        self.game.view(who, &self.catalog, self.now)
    }
    fn price(&self) -> f64 {
        self.game.price(self.game.items(), &self.catalog) as f64 / 100.0
    }
}

fn five() -> Settings {
    Settings {
        rounds: 5,
        ..Settings::default()
    }
}

#[test]
fn a_tv_game_from_start_to_end() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    let (dan, _) = t.join("Dan");
    t.start();
    assert_eq!(t.game.take_events(), [Event::Started { players: 2 }]);
    for round in 1..=5 {
        assert_eq!((t.game.phase, t.game.round), (Phase::Guess, round));
        let price = t.price();
        t.guess(&ana, price);
        assert_eq!(t.game.phase, Phase::Guess);
        t.guess(&dan, price * 3.0);
        t.wait(900);
        assert_eq!(t.game.phase, Phase::Reveal);
        let seen = t.see(&ana);
        let reveal = seen.reveal.unwrap();
        assert_eq!(reveal.price, price);
        assert_eq!(
            (reveal.results[0].points, reveal.results[1].points),
            (175, 0)
        );
        assert_eq!(seen.scores[0].score, 175 * round);
        t.next();
    }
    assert_eq!(t.game.phase, Phase::Final);
    assert_eq!(t.game.take_events(), [Event::Finished]);
    t.start();
    assert_eq!((t.game.phase, t.game.round), (Phase::Guess, 1));
    assert!(t.see(&ana).scores.iter().all(|s| s.score == 0));
}

/// The reason for the server: no screen, not even the host's, may get a price before the reveal.
#[test]
fn no_price_leaves_the_server_while_guessing() {
    for (category, mode) in [
        (Category::Super, Mode::Single),
        (Category::Super, Mode::Basket),
        (Category::Fast, Mode::Single),
        (Category::Home, Mode::Single),
    ] {
        for screen in [Screen::Tv, Screen::Phones, Screen::Solo] {
            let settings = Settings {
                category,
                mode,
                ..five()
            };
            let mut t = Table::new(screen, settings);
            let player = if screen == Screen::Solo {
                t.host.clone()
            } else {
                t.join("Ana").0
            };
            t.start();
            while t.game.phase == Phase::Guess {
                for who in [&t.host, &player] {
                    let s = t.see(who);
                    assert!(s.reveal.is_none() && s.history.is_empty() && !s.items.is_empty());
                    // the source would tell which supermarket it is
                    let json = serde_json::to_string(&s).unwrap();
                    assert!(
                        !json.contains("price") && !json.contains("source"),
                        "{json}"
                    );
                }
                t.reveal();
                assert!(t.see(&t.host).reveal.is_some());
                t.next();
            }
        }
    }
}

#[test]
fn the_timer_reveals_and_the_next_round_starts_by_itself() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    t.start();
    assert_eq!(t.see(&ana).ends_in, Some(30_000));
    assert_eq!(t.game.next_wake(), t.now + 30_000);
    t.wait(29_999);
    assert_eq!(t.game.phase, Phase::Guess);
    t.wait(1);
    assert_eq!(t.game.phase, Phase::Reveal);
    // too late
    t.guess(&ana, 5.0);
    assert!(t.see(&ana).reveal.unwrap().results.is_empty());
    assert_eq!(t.game.next_wake(), t.now + AUTO_NEXT);
    t.wait(AUTO_NEXT);
    assert_eq!((t.game.phase, t.game.round), (Phase::Guess, 2));
}

#[test]
fn a_late_guess_is_refused_even_if_the_alarm_is_late() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    t.start();
    t.now += 30_001;
    t.guess(&ana, 5.0);
    assert_eq!(t.game.phase, Phase::Reveal);
    assert!(t.see(&ana).reveal.unwrap().results.is_empty());
}

#[test]
fn a_reload_keeps_the_player_but_leaving_does_not_hold_up_the_game() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, token) = t.join("Ana");
    let (dan, _) = t.join("Dan");
    t.start();
    t.guess(&ana, 5.0);
    t.game.disconnect(&ana, false, t.now);
    t.wait(5000);
    assert_eq!(t.see(&t.host).players.len(), 2);
    let (again, same) = t.try_join("Ana", Some(&token)).unwrap();
    assert_eq!((&again, &same), (&ana, &token));
    assert_eq!(t.see(&again).you.unwrap().guess, Some(5.0));
    // Dan's phone is gone: after a while the round no longer waits for it
    t.game.disconnect(&dan, false, t.now);
    t.wait(AWAY);
    assert_eq!(t.see(&t.host).players.len(), 1);
    t.wait(900);
    assert_eq!(t.game.phase, Phase::Reveal);
}

#[test]
fn an_empty_game_waits_and_is_then_deleted() {
    let mut t = Table::new(Screen::Tv, five());
    t.start();
    t.reveal();
    t.game.disconnect(&t.host.clone(), false, t.now);
    t.wait(AUTO_NEXT * 4);
    assert_eq!((t.game.phase, t.game.round), (Phase::Reveal, 1));
    assert!(!t.game.expired(t.now));
    assert_eq!(t.game.next_wake(), 1000 + KEEP);
    assert!(t.game.expired(t.game.next_wake()));
}

#[test]
fn only_the_host_can_run_the_game() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    let (dan, _) = t.join("Dan");
    let dan_id = dan.player.clone().unwrap();
    for message in [
        ClientMessage::Start { seen: vec![] },
        ClientMessage::Lock { locked: true },
        ClientMessage::Remove { id: dan_id },
        ClientMessage::AddManual { name: "X".into() },
        ClientMessage::Settings {
            settings: Settings {
                rounds: 30,
                ..five()
            },
        },
    ] {
        t.send(&ana, message);
    }
    assert_eq!((t.game.phase, t.game.locked), (Phase::Lobby, false));
    assert_eq!(t.see(&t.host).players.len(), 2);
    assert_eq!(t.game.settings.rounds, 5);
    assert_eq!(t.game.join_host("wrong", 0), Err(ErrorCode::NotFound));
    // someone else's token is needed to act for them
    t.start();
    t.guess(&Sender::default(), 5.0);
    assert!(t.game.guesses.is_empty());
}

#[test]
fn the_host_can_remove_players_and_lock_the_game() {
    let mut t = Table::new(Screen::Phones, five());
    let (ana, ana_token) = t.join("Ana");
    let (_, dan_token) = t.join("Dan");
    let id = ana.player.clone().unwrap();
    t.host(ClientMessage::Remove { id });
    assert_eq!(t.try_join("Ana", Some(&ana_token)), Err(ErrorCode::Removed));
    t.host(ClientMessage::Lock { locked: true });
    assert_eq!(t.try_join("Eva", None), Err(ErrorCode::Locked));
    assert!(t.try_join("Dan", Some(&dan_token)).is_ok());
    // the host can't be removed from their own game
    let host_id = t.host.player.clone().unwrap();
    t.host(ClientMessage::Remove { id: host_id });
    assert_eq!(t.see(&t.host).players.len(), 2);
}

#[test]
fn there_is_a_limit_on_players_and_names_are_unique() {
    let mut t = Table::new(Screen::Tv, five());
    for _ in 0..MAX_PLAYERS {
        t.join("Ana");
    }
    assert_eq!(t.try_join("Ana", None), Err(ErrorCode::Full));
    let mut names: Vec<_> = (t.see(&t.host).players.into_iter())
        .map(|p| p.name)
        .collect();
    assert_eq!(names[..2], ["Ana", "Ana (2)"]);
    names.sort();
    names.dedup();
    assert_eq!(names.len(), MAX_PLAYERS);
}

#[test]
fn guesses_typed_by_the_host() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    t.host(ClientMessage::AddManual {
        name: "Bunica".into(),
    });
    t.start();
    let id = (t.see(&t.host).players.into_iter())
        .find(|p| p.manual)
        .unwrap()
        .id;
    let price = t.price();
    let (game, round) = (t.game.game, t.game.round);
    let typed = |value| ClientMessage::ManualGuess {
        game,
        round,
        id: id.clone(),
        value,
    };
    t.guess(&ana, price);
    t.host(typed(Some(1.0)));
    t.host(typed(None));
    t.host(typed(Some(price)));
    // the host may still be typing, so the round doesn't end by itself
    t.wait(5000);
    assert_eq!(t.game.phase, Phase::Guess);
    // a player can't type for others
    t.send(&ana, typed(Some(1.0)));
    t.reveal();
    let results = t.see(&t.host).reveal.unwrap().results;
    assert_eq!(results.len(), 2);
    // same price: the speed bonus goes to the guess that has a time
    assert_eq!((results[0].points, results[0].fast), (195, 20));
    assert_eq!((results[1].points, results[1].fast), (175, 0));
}

#[test]
fn a_solo_game() {
    let mut t = Table::new(Screen::Solo, Settings { timer: 0, ..five() });
    let me = t.host.clone();
    assert_eq!(t.try_join("Ana", None), Err(ErrorCode::NotFound));
    t.start();
    for round in 1..=5 {
        if round == 3 {
            t.reveal(); // "I don't know"
        } else {
            let price = t.price();
            t.guess(&me, price);
        }
        // the price shows at once, there is no bonus for the closest, and nothing moves by itself
        let s = t.see(&me);
        assert_eq!((s.phase, s.next_in, s.ends_in), (Phase::Reveal, None, None));
        assert_eq!(
            s.reveal
                .unwrap()
                .results
                .iter()
                .map(|r| r.points)
                .sum::<u32>(),
            if round == 3 { 0 } else { 150 }
        );
        t.next();
    }
    let s = t.see(&me);
    assert_eq!(
        (s.phase, s.history.len(), s.scores[0].score),
        (Phase::Final, 5, 600)
    );
    assert_eq!((s.history[2].guess, s.history[0].precision), (None, 100));
    assert!(t.game.take_events().is_empty());
}

#[test]
fn settings_are_checked() {
    let mut t = Table::new(Screen::Tv, Settings::default());
    let mut set = |category, mode, rounds, timer, chains: &[&str]| {
        let chains = chains.iter().map(|c| c.to_string()).collect();
        t.host(ClientMessage::Settings {
            settings: Settings {
                category,
                mode,
                deal: Deal::Buy,
                chains,
                rounds,
                timer,
            },
        });
        t.game.settings.clone()
    };
    let s = set(Category::Super, Mode::Basket, 7, 30, &["KFC"]);
    assert_eq!((s.rounds, s.timer, s.chains.len()), (10, 45, 0));
    let s = set(Category::Home, Mode::Basket, 30, 45, &[]);
    assert_eq!((s.mode, s.rounds, s.timer), (Mode::Single, 30, 90));
    // the longer time is only a suggestion
    assert_eq!(set(Category::Home, Mode::Single, 30, 20, &[]).timer, 20);
    let s = set(Category::Fast, Mode::Single, 5, 0, &["KFC", "Nope"]);
    assert_eq!((s.chains, s.timer), (vec!["KFC".to_owned()], 0));
}

#[test]
fn rounds_use_the_chosen_products() {
    let kfc = Settings {
        category: Category::Fast,
        chains: vec!["KFC".into()],
        ..five()
    };
    let mut t = Table::new(Screen::Tv, kfc);
    t.start();
    assert!(
        t.game
            .deck
            .iter()
            .flatten()
            .all(|id| t.catalog.get(id).unwrap().store == "KFC")
    );
    // only as many rounds as there are properties
    let mut t = Table::new(
        Screen::Tv,
        Settings {
            category: Category::Home,
            rounds: 30,
            ..Settings::default()
        },
    );
    t.start();
    let homes = t.catalog.homes(Deal::Buy).count();
    assert_eq!(t.see(&t.host).rounds as usize, homes.min(30));
    // baskets: 4-5 products, none twice while there are others left
    let mut t = Table::new(
        Screen::Tv,
        Settings {
            mode: Mode::Basket,
            rounds: 30,
            ..five()
        },
    );
    t.start();
    assert!(t.game.deck.iter().all(|b| (4..=5).contains(&b.len())));
    let mut all: Vec<_> = t.game.deck.iter().flatten().collect();
    let n = all.len();
    all.sort();
    all.dedup();
    assert_eq!(all.len(), n);
}

#[test]
fn values_a_phone_cannot_send_are_ignored() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    t.start();
    for v in [0.0, -5.0, f64::NAN, f64::INFINITY, 100_000.0] {
        t.guess(&ana, v);
    }
    assert!(t.game.guesses.is_empty());
    // a message for another round
    let (game, round) = (t.game.game, t.game.round + 1);
    t.send(
        &ana,
        ClientMessage::Guess {
            game,
            round,
            value: 5.0,
        },
    );
    assert!(t.game.guesses.is_empty());
}

#[test]
fn a_saved_game_goes_on_after_a_restart() {
    let mut t = Table::new(Screen::Tv, five());
    let (ana, _) = t.join("Ana");
    t.join("Dan");
    t.start();
    t.guess(&ana, 5.0);
    let saved = serde_json::to_string(&t.game).unwrap();
    t.game = serde_json::from_str(&saved).unwrap();
    // only Ana's connection survived
    t.game.reconnect_all(std::slice::from_ref(&ana), t.now);
    assert_eq!(t.see(&ana).you.unwrap().guess, Some(5.0));
    t.wait(AWAY);
    assert_eq!(t.game.phase, Phase::Guess);
    t.wait(900);
    assert_eq!(t.game.phase, Phase::Reveal);
}
