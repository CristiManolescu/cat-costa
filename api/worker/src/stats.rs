//! The games counter: daily totals in the D1 database cat-costa-stats (tables in `api/schema.sql`).
//! No names, game codes, addresses or anything else about a person or a single game.

use game::engine::Event;
use game::protocol::{Category, Mode, Screen, Settings};
use js_sys::{Date, Object, Reflect};
use worker::wasm_bindgen::JsValue;
use worker::{Env, Result};

pub async fn count(env: Env, event: Event, screen: Screen, settings: Settings) -> Result<()> {
    let screen = match screen {
        Screen::Tv => "tv",
        Screen::Phones => "phones",
        Screen::Solo => return Ok(()),
    };
    let category = match settings.category {
        Category::Super => "super",
        Category::Fast => "fast",
        Category::Home => "home",
    };
    let mode = match settings.mode {
        Mode::Single => "single",
        Mode::Basket => "basket",
    };
    let (started, finished, players) = match event {
        Event::Started { players } => (1, 0, players),
        Event::Finished => (0, 1, 0),
    };
    env.d1("DB")?
        .prepare(
            "INSERT INTO games (day, screen, category, mode, started, finished, players)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT (day, screen, category, mode) DO UPDATE SET
             started = started + ?5, finished = finished + ?6, players = players + ?7",
        )
        .bind(&[
            today()?,
            screen.into(),
            category.into(),
            mode.into(),
            started.into(),
            finished.into(),
            players.into(),
        ])?
        .run()
        .await?;
    Ok(())
}

/// YYYY-MM-DD in Romania.
fn today() -> Result<JsValue> {
    let options = Object::new();
    Reflect::set(&options, &"timeZone".into(), &"Europe/Bucharest".into())?;
    Ok(Date::new_0()
        .to_locale_date_string("sv-SE", &options)
        .into())
}
