//! One Durable Object per game code: it holds the game, its connections and its clock.
//! Between messages Cloudflare may put it to sleep; the connections stay open, and the game is
//! read back from storage when something happens.

use crate::{CATALOG, Secure, stats};
use game::engine::{Game, Sender};
use game::protocol::{ClientMessage, CreateGame, ErrorCode, Screen, ServerMessage};
use serde::{Deserialize, Serialize};
use std::cell::{Cell, RefCell};
use worker::*;

const GAME: &str = "game";
const COUNTED: &str = "counted";
const MAX_CONNECTIONS: usize = 200;
/// The host's `start` message lists the products already seen; everything else is short.
const MAX_MESSAGE: usize = 2000;
const MAX_HOST_MESSAGE: usize = 64_000;
/// Tells the site not to connect again.
const GOODBYE: u16 = 4000;

/// What the worker sends to create a game.
#[derive(Serialize, Deserialize)]
pub struct NewRoom {
    pub code: String,
    pub counted: bool,
    pub create: CreateGame,
}

/// Kept with each connection, also while the object sleeps.
#[derive(Clone, Default, Serialize, Deserialize)]
struct Connection {
    id: u32,
    /// none until the first message
    who: Option<Sender>,
}

#[durable_object]
pub struct Room {
    state: State,
    env: Env,
    game: RefCell<Option<Game>>,
    alarm: Cell<Option<i64>>,
}

impl DurableObject for Room {
    fn new(state: State, env: Env) -> Self {
        // "ping" is answered without waking the object
        if let Ok(pair) = worker_sys::WebSocketRequestResponsePair::new("ping", "pong") {
            state.set_websocket_auto_response(&pair);
        }
        Self {
            state,
            env,
            game: RefCell::new(None),
            alarm: Cell::new(None),
        }
    }

    async fn fetch(&self, mut req: Request) -> Result<Response> {
        self.load().await?;
        if req.method() == Method::Post {
            return self.create(req.json().await?).await;
        }
        if self.state.get_websockets().len() >= MAX_CONNECTIONS {
            return Response::error("Too many connections", 503);
        }
        let pair = WebSocketPair::new()?;
        self.state.accept_web_socket(&pair.server);
        let connection = Connection {
            id: getrandom::u32().unwrap_or_default(),
            who: None,
        };
        pair.server.serialize_attachment(connection)?;
        // a browser can't read an HTTP error here, so the reason is sent as a message
        if self.game.borrow().is_none() {
            refuse(&pair.server, ErrorCode::NotFound);
        }
        Response::from_websocket(pair.client)
    }

    async fn websocket_message(
        &self,
        ws: WebSocket,
        message: WebSocketIncomingMessage,
    ) -> Result<()> {
        self.load().await?;
        let mut connection = connection_of(&ws);
        let is_host = connection.who.as_ref().is_some_and(|w| w.host);
        let limit = if is_host {
            MAX_HOST_MESSAGE
        } else {
            MAX_MESSAGE
        };
        let message = match message {
            WebSocketIncomingMessage::String(s) if s.len() <= limit => {
                serde_json::from_str::<ClientMessage>(&s).ok()
            }
            _ => None,
        };
        let Some(message) = message else {
            refuse(&ws, ErrorCode::BadMessage);
            return Ok(());
        };
        let now = now();
        let mut quiet_from = None;
        {
            let mut game = self.game.borrow_mut();
            let Some(game) = game.as_mut() else {
                refuse(&ws, ErrorCode::NotFound);
                return Ok(());
            };
            match (connection.who.clone(), message) {
                (None, first) => {
                    let joined = match first {
                        ClientMessage::Host { token } => {
                            game.join_host(&token, now).map(|who| (who, token))
                        }
                        ClientMessage::Join { name, token } => {
                            game.join(&name, token.as_deref(), &mut Secure, now)
                        }
                        _ => Err(ErrorCode::BadMessage),
                    };
                    match joined {
                        Ok((who, token)) => {
                            connection.who = Some(who);
                            ws.serialize_attachment(&connection)?;
                            send(&ws, &ServerMessage::Welcome { token });
                        }
                        Err(code) => {
                            refuse(&ws, code);
                            return Ok(());
                        }
                    }
                    game.tick(&CATALOG, now);
                }
                (Some(who), ClientMessage::Leave) => {
                    connection.who = None;
                    ws.serialize_attachment(&connection)?;
                    if !self.connected_elsewhere(&who, connection.id) {
                        game.disconnect(&who, true, now);
                    }
                    game.tick(&CATALOG, now);
                    let _ = ws.close(Some(GOODBYE), Some("left"));
                }
                (Some(who), message) => {
                    let is_guess = matches!(
                        message,
                        ClientMessage::Guess { .. } | ClientMessage::ManualGuess { .. }
                    );
                    let before = (game.phase, game.game, game.round);
                    let removed = game.handle(&who, message, &CATALOG, &mut Secure, now);
                    for ws in self.state.get_websockets() {
                        let player = connection_of(&ws).who.and_then(|w| w.player);
                        if player.is_some_and(|p| removed.contains(&p)) {
                            ws.serialize_attachment(Connection::default())?;
                            refuse(&ws, ErrorCode::Removed);
                        }
                    }
                    // with a TV, a guess changes nothing on the other phones
                    if is_guess
                        && game.screen == Screen::Tv
                        && before == (game.phase, game.game, game.round)
                    {
                        quiet_from = Some(connection.id);
                    }
                }
            }
        }
        self.settle(quiet_from).await
    }

    async fn websocket_close(
        &self,
        ws: WebSocket,
        _code: usize,
        _reason: String,
        _was_clean: bool,
    ) -> Result<()> {
        // without an answer, the browser would wait and not notice that it has to connect again
        let _ = ws.close(Some(1000), Some("bye"));
        self.gone(&ws).await
    }

    async fn websocket_error(&self, ws: WebSocket, _error: Error) -> Result<()> {
        self.gone(&ws).await
    }

    async fn alarm(&self) -> Result<Response> {
        self.alarm.set(None);
        self.load().await?;
        let now = now();
        let expired = match self.game.borrow().as_ref() {
            Some(game) => game.expired(now),
            None => true,
        };
        if expired {
            self.game.replace(None);
            for ws in self.state.get_websockets() {
                refuse(&ws, ErrorCode::NotFound);
            }
            self.state.storage().delete_all().await?;
            return Response::empty();
        }
        let changed = (self.game.borrow_mut().as_mut()).is_some_and(|g| g.tick(&CATALOG, now));
        if changed {
            self.settle(None).await?;
        } else {
            self.schedule().await?;
        }
        Response::empty()
    }
}

impl Room {
    /// Reads the game back after the object slept or restarted.
    async fn load(&self) -> Result<()> {
        if self.game.borrow().is_some() {
            return Ok(());
        }
        let saved: Option<String> = self.state.storage().get(GAME).await?;
        if let Some(saved) = saved
            && self.game.borrow().is_none()
        {
            let mut game: Game = serde_json::from_str(&saved)?;
            let connected: Vec<Sender> = (self.state.get_websockets().iter())
                .filter_map(|ws| connection_of(ws).who)
                .collect();
            game.reconnect_all(&connected, now());
            self.game.replace(Some(game));
        }
        Ok(())
    }

    async fn create(&self, new: NewRoom) -> Result<Response> {
        let now = now();
        let in_use = (self.game.borrow().as_ref()).is_some_and(|g| !g.expired(now));
        if in_use {
            return Response::error("In use", 409);
        }
        let game = Game::new(new.code, new.create, &CATALOG, &mut Secure, now);
        let token = game.host_token().to_owned();
        self.game.replace(Some(game));
        self.state.storage().put(COUNTED, new.counted).await?;
        self.settle(None).await?;
        Response::ok(token)
    }

    async fn gone(&self, ws: &WebSocket) -> Result<()> {
        self.load().await?;
        let connection = connection_of(ws);
        let Some(who) = connection.who else {
            return Ok(());
        };
        if self.connected_elsewhere(&who, connection.id) {
            return Ok(());
        }
        if let Some(game) = self.game.borrow_mut().as_mut() {
            game.disconnect(&who, false, now());
        }
        self.settle(None).await
    }

    /// The same player or host on another connection: a second tab, or a reload that was faster
    /// than the old connection's goodbye.
    fn connected_elsewhere(&self, who: &Sender, except: u32) -> bool {
        (self.state.get_websockets().iter())
            .map(connection_of)
            .any(|c| c.id != except && c.who.as_ref() == Some(who))
    }

    /// After every change: tell the screens, save, count, and set the clock.
    /// `quiet_from`: only this connection and the host need the news.
    async fn settle(&self, quiet_from: Option<u32>) -> Result<()> {
        let (saved, events, screen, settings) = {
            let mut game = self.game.borrow_mut();
            let Some(game) = game.as_mut() else {
                return Ok(());
            };
            let now = now();
            for ws in self.state.get_websockets() {
                let Connection { id, who: Some(who) } = connection_of(&ws) else {
                    continue;
                };
                if quiet_from.is_none_or(|from| from == id || who.host) {
                    let state = Box::new(game.view(&who, &CATALOG, now));
                    send(&ws, &ServerMessage::State { state });
                }
            }
            let saved = serde_json::to_string(game)?;
            (
                saved,
                game.take_events(),
                game.screen,
                game.settings.clone(),
            )
        };
        // messages are held back until this is stored, so the screens never see a change that was lost
        self.state.storage().put(GAME, saved).await?;
        if !events.is_empty() && self.state.storage().get(COUNTED).await? == Some(true) {
            for event in events {
                let (env, settings) = (self.env.clone(), settings.clone());
                // if counting fails, the game goes on
                self.state.wait_until(async move {
                    if let Err(e) = stats::count(env, event, screen, settings).await {
                        console_error!("games counter: {e}");
                    }
                });
            }
        }
        self.schedule().await
    }

    /// An earlier alarm is left as it is: it finds nothing to do and sets the right one.
    async fn schedule(&self) -> Result<()> {
        let wake = self.game.borrow().as_ref().map(Game::next_wake);
        if let Some(wake) = wake
            && self.alarm.get().is_none_or(|set| wake < set)
        {
            self.alarm.set(Some(wake));
            self.state
                .storage()
                .set_alarm((wake - now()).max(0))
                .await?;
        }
        Ok(())
    }
}

fn now() -> i64 {
    Date::now().as_millis() as i64
}

fn connection_of(ws: &WebSocket) -> Connection {
    (ws.deserialize_attachment().ok().flatten()).unwrap_or_default()
}

/// A connection that is closing can't receive anything; its close event follows.
fn send(ws: &WebSocket, message: &ServerMessage) {
    if let Ok(text) = serde_json::to_string(message) {
        let _ = ws.send_with_str(text);
    }
}

fn refuse(ws: &WebSocket, code: ErrorCode) {
    send(ws, &ServerMessage::Error { code });
    let _ = ws.close(Some(GOODBYE), Some("refused"));
}
