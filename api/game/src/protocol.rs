//! Every message between the site and the server.
//! `pnpm types` turns these into `web/src/protocol.ts`, so both sides always agree.
//!
//! Prices and guesses travel as plain numbers: lei with bani (12.5) or whole euros.

use serde::{Deserialize, Serialize};
#[cfg(feature = "ts")]
use ts_rs::TS;

/// Adds what every message type needs.
macro_rules! message {
    ($($(#[$meta:meta])* pub $kind:ident $name:ident $body:tt)*) => {$(
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        #[cfg_attr(feature = "ts", derive(TS), ts(export, export_to = "protocol.ts"))]
        $(#[$meta])*
        pub $kind $name $body
    )*};
}

message! {
    /// How the game is shown: on a TV, only on phones, or to one player alone.
    #[derive(Copy, Eq)]
    pub enum Screen { Tv, Phones, Solo }

    #[derive(Copy, Eq)]
    pub enum Category { Super, Fast, Home }

    #[derive(Copy, Eq)]
    pub enum Mode { Single, Basket }

    #[derive(Copy, Eq)]
    pub enum Phase { Lobby, Guess, Reveal, Final }

    /// For properties: to buy, or to rent.
    #[derive(Copy, Eq, Default)]
    pub enum Deal { #[default] Buy, Rent }

    /// `Rent` = euros a month
    #[derive(Copy, Eq)]
    pub enum Currency { Lei, Eur, Rent }

    /// What the host chooses before a game.
    #[derive(Eq)]
    pub struct Settings {
        pub category: Category,
        pub mode: Mode,
        /// only used for properties; choices saved on a device before this existed don't have it
        #[serde(default)]
        pub deal: Deal,
        /// fast-food chains; empty = all
        pub chains: Vec<String>,
        pub rounds: u32,
        /// seconds for each round; 0 = no limit
        pub timer: u32,
    }

    /// `POST /api/games`
    pub struct CreateGame {
        pub screen: Screen,
        /// the host's name, when the host also plays
        pub name: Option<String>,
        pub settings: Option<Settings>,
    }

    /// The answer to `CreateGame`. The token proves who the host is.
    pub struct CreatedGame { pub code: String, pub token: String }

    /// From a screen to the server. The first message must be `host` or `join`.
    #[serde(tag = "type", rename_all_fields = "camelCase")]
    pub enum ClientMessage {
        /// the device that created the game
        Host { token: String },
        /// a player; the token is the one from an earlier `welcome`, after a reload
        Join { name: String, token: Option<String> },
        /// a player who leaves on purpose
        Leave,
        Guess { game: u32, round: u32, value: f64 },

        // only from the host:
        Settings { settings: Settings },
        /// `seen`: products from this device's earlier games, the ones shown longest ago first
        Start { seen: Vec<String> },
        Reveal { game: u32, round: u32 },
        Next { game: u32, round: u32 },
        Lobby,
        /// a player without a phone, whose guesses the host types
        AddManual { name: String },
        ManualGuess { game: u32, round: u32, id: String, value: Option<f64> },
        Remove { id: String },
        /// locked = nobody new can join
        Lock { locked: bool },
    }

    /// From the server to one screen.
    #[serde(tag = "type", rename_all_fields = "camelCase")]
    pub enum ServerMessage {
        Welcome { token: String },
        State { state: Box<State> },
        Error { code: ErrorCode },
    }

    #[derive(Copy, Eq)]
    pub enum ErrorCode {
        /// no such game, or it is over
        NotFound,
        /// the host doesn't let anyone else in
        Locked,
        Full,
        /// the host removed this player
        Removed,
        BadMessage,
    }

    /// Everything one screen shows. There is no price in it before the reveal.
    pub struct State {
        pub code: String,
        pub screen: Screen,
        pub phase: Phase,
        /// goes up with every new game on the same code
        pub game: u32,
        pub round: u32,
        pub rounds: u32,
        pub currency: Currency,
        pub settings: Settings,
        pub locked: bool,
        /// this round's products
        pub items: Vec<Item>,
        /// the property's details, while guessing
        pub home: Option<HomeDetails>,
        /// milliseconds until the price is revealed; none = no limit
        pub ends_in: Option<u32>,
        /// milliseconds until the next round starts by itself
        pub next_in: Option<u32>,
        pub reveal: Option<Reveal>,
        /// the standings, best first
        pub scores: Vec<Score>,
        /// how close the team's average guesses were, in percent
        pub team_precision: u32,
        /// empty for a player who watches the TV
        pub players: Vec<PlayerInfo>,
        pub you: Option<You>,
        /// what can be chosen; only for the host, before a game
        pub choices: Option<Choices>,
        /// every round of a solo game, at its end
        pub history: Vec<PastRound>,
    }

    pub struct Item {
        pub id: String,
        pub name: String,
        pub size: String,
        /// the restaurant; supermarkets are kept secret until the reveal, and then only in the source
        pub store: Option<String>,
        pub photo: String,
    }

    pub struct HomeDetails {
        pub photos: Vec<String>,
        /// name and value; the first four are shown large
        pub facts: Vec<(String, String)>,
        pub description: String,
        /// made up, not a real listing
        pub example: bool,
    }

    pub struct Reveal {
        pub price: f64,
        /// the price of each item, in the order of `items`
        pub prices: Vec<f64>,
        /// best guess first
        pub results: Vec<GuessResult>,
        pub team: Option<TeamResult>,
        pub source: String,
        pub home: Option<HomeReveal>,
    }

    pub struct GuessResult {
        pub id: String,
        pub name: String,
        pub guess: f64,
        pub points: u32,
        /// points for being faster than others with the same price, included in `points`
        pub fast: u32,
        pub exact: bool,
    }

    pub struct TeamResult { pub average: f64, pub points: u32 }

    pub struct HomeReveal { pub price_per_meter: u32, pub url: Option<String> }

    pub struct Score { pub id: String, pub name: String, pub score: u32 }

    pub struct PlayerInfo {
        pub id: String,
        pub name: String,
        /// without a phone
        pub manual: bool,
        pub answered: bool,
        /// only for a player without a phone, and only for the host
        pub guess: Option<f64>,
    }

    /// The player on this phone.
    pub struct You { pub id: String, pub name: String, pub guess: Option<f64> }

    pub struct Choices {
        pub chains: Vec<String>,
        /// properties for sale
        pub homes: u32,
        pub example_homes: bool,
        /// properties to rent; 0 = renting can't be chosen yet
        pub rentals: u32,
    }

    pub struct PastRound {
        pub items: Vec<Item>,
        pub price: f64,
        pub guess: Option<f64>,
        pub points: u32,
        /// points for closeness alone, without bonuses
        pub precision: u32,
    }

    /// One photo to check, from `GET /api/photos`.
    pub struct PhotoCheck { pub id: String, pub photo: String }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            category: Category::Super,
            mode: Mode::Single,
            deal: Deal::Buy,
            chains: Vec::new(),
            rounds: 10,
            timer: 30,
        }
    }
}
