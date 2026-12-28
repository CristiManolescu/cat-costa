//! The server on Cloudflare. The site itself is served as plain files; only `/api/` runs this:
//!
//! - `POST /api/games` creates a game and returns its code and the host's token;
//! - `GET /api/games/ABCD/ws` connects a screen to a game (WebSocket, messages in `game::protocol`);
//! - `GET /api/photos` lists every photo, for the check page.

mod room;
mod stats;

use game::Random;
use game::catalog::Catalog;
use game::protocol::{CreateGame, CreatedGame};
use room::NewRoom;
use std::sync::LazyLock;
use worker::*;

static CATALOG: LazyLock<Catalog> =
    LazyLock::new(|| Catalog::load().expect("api/data is checked by the tests"));

const MAX_BODY: usize = 2000;
const CODE_TRIES: usize = 8;

/// Random numbers from the runtime's secure source.
struct Secure;
impl Random for Secure {
    fn next_u32(&mut self) -> u32 {
        getrandom::u32().expect("the runtime always has a random source")
    }
}

#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let path = req.path();
    let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
    let answer = match (req.method(), parts.as_slice()) {
        (Method::Get, ["api", "photos"]) => Response::from_json(&CATALOG.photos()),
        (Method::Post, ["api", "games"]) => create(req, &env).await,
        (Method::Get, ["api", "games", code, "ws"]) => connect(&req, &env, code).await,
        _ => Response::error("Not found", 404),
    };
    answer.inspect(|r| {
        // a WebSocket's answer can't be changed
        if r.status_code() != 101 {
            let _ = r.headers().set("cache-control", "no-store");
        }
    })
}

async fn create(mut req: Request, env: &Env) -> Result<Response> {
    if !same_site(&req)? {
        return Response::error("Forbidden", 403);
    }
    if !allowed(&req, env, "CREATE_LIMIT").await? {
        return Response::error("Too many requests", 429);
    }
    let body = req.text().await?;
    let create = (body.len() <= MAX_BODY)
        .then(|| serde_json::from_str::<CreateGame>(&body).ok())
        .flatten();
    let Some(create) = create else {
        return Response::error("Bad request", 400);
    };
    // test copies of the site share the live statistics table, so they aren't counted
    let host = req.headers().get("host")?.unwrap_or_default();
    let counted = !host.ends_with(".workers.dev");
    let rooms = env.durable_object("ROOMS")?;
    for _ in 0..CODE_TRIES {
        let code = Secure.letters(4);
        let new = NewRoom {
            code: code.clone(),
            counted,
            create: create.clone(),
        };
        let mut init = RequestInit::new();
        init.with_method(Method::Post)
            .with_body(Some(serde_json::to_string(&new)?.into()));
        let ask = Request::new_with_init("https://room/create", &init)?;
        let mut answer = rooms.get_by_name(&code)?.fetch_with_request(ask).await?;
        match answer.status_code() {
            200 => {
                let token = answer.text().await?;
                return Response::from_json(&CreatedGame { code, token });
            }
            409 => {} // the code is in use: try another
            status => return Response::error("The game could not be created", status),
        }
    }
    Response::error("No free code", 503)
}

async fn connect(req: &Request, env: &Env, code: &str) -> Result<Response> {
    let upgrade = req.headers().get("upgrade")?.unwrap_or_default();
    if !upgrade.eq_ignore_ascii_case("websocket") {
        return Response::error("Expected a WebSocket", 426);
    }
    if !same_site(req)? {
        return Response::error("Forbidden", 403);
    }
    if code.len() != 4 || !code.bytes().all(|b| b.is_ascii_uppercase()) {
        return Response::error("Not found", 404);
    }
    if !allowed(req, env, "JOIN_LIMIT").await? {
        return Response::error("Too many requests", 429);
    }
    let room = env.durable_object("ROOMS")?.get_by_name(code)?;
    room.fetch_with_request(req.clone()?).await
}

/// Only the game's own pages may use the server from a browser.
fn same_site(req: &Request) -> Result<bool> {
    let headers = req.headers();
    let (origin, host) = (headers.get("origin")?, headers.get("host")?);
    Ok(match (origin, host) {
        (Some(origin), Some(host)) => origin.split_once("://").is_some_and(|(_, o)| o == host),
        _ => false,
    })
}

/// The address is only used to limit repeated requests, never stored.
async fn allowed(req: &Request, env: &Env, limiter: &str) -> Result<bool> {
    let address = req.headers().get("cf-connecting-ip")?;
    let key = address.unwrap_or_else(|| "local".into());
    Ok(env.rate_limiter(limiter)?.limit(key).await?.success)
}
