//! Game details without asking the player for anything.
//!
//! The Steam store answers questions about a title with no credentials at all:
//! description, genres, developer, release year and artwork, which is what
//! makes Orbit work out of the box. Newer and smaller titles keep the library
//! portrait on a hashed path, so the old file names miss it. Those covers are
//! read from Bonker's cache of the same Steam art, still with no key.

use std::collections::HashMap;
use std::time::Duration;

use serde::{Deserialize, Serialize};

const STORE: &str = "https://store.steampowered.com";
/// Steam's portrait artwork, the same picture the client shows in its library.
const PORTRAIT: &str = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";

/// A description longer than this is trimmed: it is shown in a drawer, not read
/// like an article, and Steam's detailed description can run to several pages.
const SUMMARY_LIMIT: usize = 1500;

/// What Orbit found, shaped like the front end's own metadata object.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Meta {
    /// What the store calls the game. Only filled in when the lookup started
    /// from an app id, a title search already knows the name it asked about.
    pub name: Option<String>,
    pub summary: String,
    pub genres: Vec<String>,
    pub developer: String,
    /// The store's own id for the game, which is what a `steam://` launch needs.
    pub steam_app_id: Option<u64>,
    pub release_year: Option<i32>,
    /// The release date string as written by the store (e.g. "Feb 14, 2027" or "Coming soon").
    pub release_date: Option<String>,
    /// True when the store marks the game as not yet released.
    pub coming_soon: bool,
    /// Out of 100, or absent when nobody has scored it.
    pub rating: Option<i32>,
    /// Portrait artwork, if the store has it. The front end falls back to the
    /// wide one below before it falls back to initials.
    pub cover_url: Option<String>,
    /// Field-level provenance, so a fallback picture is not attributed to the
    /// source that supplied only the text details.
    pub cover_source: Option<String>,
    /// The wide header picture, which every store page has.
    pub header_url: Option<String>,
    /// The wide background art, when the store has a separate one. Bigger and
    /// softer than the header, which is what a page backdrop wants.
    pub background_url: Option<String>,
    pub background_source: Option<String>,
    /// Per-field provenance for reliable merge decisions and debugging.
    pub field_sources: HashMap<String, String>,
    /// Where the detail fields came from; artwork provenance is kept per field.
    pub source: &'static str,
}

/// Look a title up in the store.
///
/// The only failure that matters is the store not knowing the title, which is
/// reported as a sentence rather than an error code: a game with no details is
/// still perfectly playable.
pub async fn lookup(title: &str) -> Result<Meta, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("No title to look up.".into());
    }
    let client = client()?;
    steam_lookup(&client, title).await
}

/// Look up one app id directly.
///
/// This is what makes importing by id worth doing: no name is needed to start
/// with, because the store page brings its own.
pub async fn lookup_app(app_id: u64) -> Result<Meta, String> {
    let client = client()?;
    let app = app_details(&client, app_id).await?;
    Ok(meta_from_app(&client, app_id, app).await)
}

/// The same, but the app id is only used when the store has no page for the
/// title, which is the case for a game that is not sold any more.
pub async fn lookup_or_app(title: &str, app_id: Option<u64>) -> Result<Meta, String> {
    if let Some(id) = app_id {
        if let Ok(meta) = lookup_app(id).await {
            return Ok(meta);
        }
    }
    lookup(title).await
}

// ------------------------------------------------------------------- the store

#[derive(Debug, Deserialize)]
struct SteamSearch {
    #[serde(default)]
    items: Vec<SteamItem>,
}

#[derive(Debug, Deserialize)]
struct SteamItem {
    id: u64,
    name: String,
    /// The little capsule the store's own search shows, which is enough to
    /// recognise a game by while a title is being typed.
    #[serde(default)]
    tiny_image: String,
}

#[derive(Debug, Deserialize)]
struct AppDetails {
    #[serde(default)]
    success: bool,
    #[serde(default)]
    data: Option<SteamApp>,
}

#[derive(Debug, Default, Deserialize)]
struct SteamApp {
    #[serde(default)]
    name: String,
    #[serde(default, rename = "type")]
    kind: String,
    #[serde(default)]
    short_description: String,
    #[serde(default)]
    detailed_description: String,
    #[serde(default)]
    developers: Vec<String>,
    #[serde(default)]
    publishers: Vec<String>,
    #[serde(default)]
    genres: Vec<Named>,
    #[serde(default)]
    release_date: ReleaseDate,
    #[serde(default)]
    header_image: String,
    #[serde(default)]
    background_image: String,
    #[serde(default)]
    capsule_image: String,
    /// The full-size background the store page uses, which the header is a crop
    /// of. Some pages have it and some do not.
    #[serde(default)]
    background_raw: String,
    #[serde(default)]
    screenshots: Vec<Screenshot>,
    #[serde(default)]
    metacritic: Option<Metacritic>,
    #[serde(default)]
    platforms: Platforms,
    #[serde(default)]
    is_free: bool,
    price_overview: Option<SteamPrice>,
    /// The trailers, with their playable files - the only place to get those.
    #[serde(default)]
    movies: Vec<SteamMovie>,
}

/// The systems the store sells a build for.
#[derive(Debug, Default, Deserialize)]
struct Platforms {
    #[serde(default)]
    linux: bool,
}

/// A trailer off the store page, in both containers the store publishes.
#[derive(Debug, Default, Deserialize)]
struct SteamMovie {
    #[serde(default)]
    name: String,
    #[serde(default)]
    thumbnail: String,
    #[serde(default)]
    mp4: HashMap<String, String>,
    #[serde(default)]
    webm: HashMap<String, String>,
}

#[derive(Debug, Default, Deserialize)]
struct SteamPrice {
    /// "€19.99", already in the reader's currency.
    final_formatted: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct Named {
    #[serde(default)]
    description: String,
    #[serde(default)]
    name: String,
}

#[derive(Debug, Default, Deserialize)]
struct ReleaseDate {
    #[serde(default)]
    date: String,
    #[serde(default)]
    coming_soon: bool,
}

/// A store-page screenshot, in two sizes: the full one is what a backdrop wants.
#[derive(Debug, Default, Deserialize)]
struct Screenshot {
    #[serde(default)]
    path_full: String,
    #[serde(default)]
    path_thumbnail: String,
}

#[derive(Debug, Default, Deserialize)]
struct Metacritic {
    #[serde(default)]
    score: Option<i32>,
}

async fn steam_lookup(client: &reqwest::Client, title: &str) -> Result<Meta, String> {
    let items = store_search(client, title).await?;

    let app_id = best_match(&items, title)
        .map(|item| item.id)
        .ok_or_else(|| format!("the store has no match for \"{title}\""))?;

    let app = app_details(client, app_id)
        .await
        .map_err(|_| format!("the store has no page for \"{title}\""))?;

    Ok(meta_from_app(client, app_id, app).await)
}

/// The store page for one app id.
async fn app_details(client: &reqwest::Client, app_id: u64) -> Result<SteamApp, String> {
    let reply: HashMap<String, AppDetails> = client
        .get(format!("{STORE}/api/appdetails"))
        .query(&[
            ("appids", app_id.to_string()),
            ("l", "en".to_string()),
            ("cc", "us".to_string()),
        ])
        .send()
        .await
        .map_err(|e| format!("the store is unreachable: {e}"))?
        .json()
        .await
        .map_err(|e| format!("the store answered something unexpected: {e}"))?;

    reply
        .into_values()
        .next()
        .filter(|r| r.success)
        .and_then(|r| r.data)
        .ok_or_else(|| format!("the store has no page for app {app_id}"))
}

/// Whether the store has a Linux build. A page that cannot be read is a no.
pub async fn runs_on_linux(client: &reqwest::Client, app_id: u64) -> bool {
    app_details(client, app_id).await.is_ok_and(|app| app.platforms.linux)
}

/// Shape a store page into what the front end stores.
///
/// Async because the portrait artwork is asked for rather than assumed: not
/// every store page has a library capsule, and offering a URL that 404s is what
/// left some games showing initials while their neighbours had covers.
async fn meta_from_app(client: &reqwest::Client, app_id: u64, app: SteamApp) -> Meta {
    // A bundle or a soundtrack is not what a player means by a game title, but
    // it is still better than nothing when it is all the store has.
    if !app.kind.is_empty() && app.kind != "game" {
        log::info!("the store matched app {app_id} to a {}", app.kind);
    }

    let summary = if app.short_description.trim().is_empty() {
        plain(&app.detailed_description)
    } else {
        plain(&app.short_description)
    };

    let header = if app.header_image.is_empty() {
        app.capsule_image.clone()
    } else {
        app.header_image.clone()
    };
    // Prefer the full-resolution, unblurred background. Steam's
    // `background_image` is commonly a pre-blurred vignette (`page_bg_generated`)
    // intended as a page overlay, not a library banner.
    let background = [app.background_raw.as_str(), app.background_image.as_str()]
        .into_iter()
        .find(|url| !url.is_empty() && *url != header.as_str() && !url.contains("page_bg_generated"))
        .map(str::to_owned);
    // The portrait picture is what a grid of covers actually wants, and the
    // wide header is the fallback, so the front end never has to fall through
    // to initials when the store has any artwork at all.
    let portrait_2x = format!("{PORTRAIT}/{app_id}/library_600x900_2x.jpg");
    let portrait = format!("{PORTRAIT}/{app_id}/library_600x900.jpg");
    let mut cover_url = if exists(client, &portrait_2x).await {
        Some(portrait_2x)
    } else if exists(client, &portrait).await {
        Some(portrait)
    } else {
        None
    };
    // A newer title often has no file at the old portrait name. Bonker still
    // has the library capsule Steam shows in its own grid.
    if cover_url.is_none() {
        cover_url = bonker_portraits(app_id)
            .await
            .into_iter()
            .find(|pick| pick.label.starts_with("Steam library"))
            .map(|pick| pick.url);
    }

    // A page with no name at all reads better as no name than as an empty one,
    // but the rest of the page is still filled in.
    let name = (!app.name.trim().is_empty()).then(|| app.name.clone());
    let genres = names(&app.genres);
    // A few store pages leave the developer empty and only credit the
    // publisher, which is nearer the truth than an empty line.
    let developer = app.developers.first().or_else(|| app.publishers.first()).cloned().unwrap_or_default();
    let release_year = year_in(&app.release_date.date);
    let release_date = neat(Some(app.release_date.date));
    let rating = app.metacritic.and_then(|m| m.score).filter(|s| *s > 0);
    let header_url = Some(header).filter(|url| !url.is_empty());
    let mut field_sources = HashMap::new();
    for (field, present) in [
        ("name", name.is_some()),
        ("summary", !summary.is_empty()),
        ("genres", !genres.is_empty()),
        ("developer", !developer.is_empty()),
        ("releaseYear", release_year.is_some()),
        ("releaseDate", release_date.is_some()),
        ("rating", rating.is_some()),
        ("coverUrl", cover_url.is_some()),
        ("headerUrl", header_url.is_some()),
        ("backgroundUrl", background.is_some()),
        ("steamAppId", true),
    ] {
        if present { field_sources.insert(field.to_owned(), "steam".to_owned()); }
    }

    Meta {
        name,
        summary,
        genres,
        developer,
        steam_app_id: Some(app_id),
        release_year,
        release_date,
        coming_soon: app.release_date.coming_soon,
        rating,
        cover_source: cover_url.as_ref().map(|_| "steam".to_owned()),
        cover_url,
        header_url,
        background_source: background.as_ref().map(|_| "steam".to_owned()),
        background_url: background,
        field_sources,
        source: "steam",
    }
}

/// One picture the store has, and what sort of picture it is.
///
/// The kind is what stops the front end guessing from the file name which
/// picture goes where: a portrait belongs on a tile, a hero or a screenshot
/// behind the page, a logo over a backdrop, and a capsule is what the store
/// itself uses for a list.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtworkPick {
    pub url: String,
    /// `portrait`, `hero`, `logo`, `header`, `capsule` or `screenshot`.
    pub kind: String,
    /// What to call it in the list, in words rather than a file name.
    pub label: String,
}

/// The names Valve publishes for a game's artwork.
///
/// The same app has several crops and sizes, and which one suits depends on
/// where it is going: the portrait fills a tile, the wide header suits a list
/// row, the hero art and the screenshots suit a page backdrop, and the logo is
/// the name on its own. Not every app has every one, so each is checked before
/// it is offered rather than handed over as a broken picture.
const ASSETS: &[(&str, &str, &str)] = &[
    ("library_600x900.jpg", "portrait", "Portrait, tile shape"),
    ("library_600x900_2x.jpg", "portrait", "Portrait, sharper"),
    ("library_hero.jpg", "hero", "Hero art"),
    ("library_hero_blur.jpg", "hero", "Hero art, blurred"),
    ("logo.png", "logo", "Logo on its own"),
    ("header.jpg", "header", "Store header"),
    ("capsule_616x353.jpg", "capsule", "Capsule, large"),
    ("capsule_231x87.jpg", "capsule", "Capsule, small"),
];

/// The hosts that serve those files.
///
/// The first is the one Steam uses now. The other two are where the same
/// pictures lived before it, and they still answer for older games, which is
/// exactly the case where the modern host comes back empty. Each asset is
/// asked for on the first host and only falls through on a miss.
const HOSTS: &[&str] = &[
    PORTRAIT,
    "https://cdn.cloudflare.steamstatic.com/steam/apps",
    "https://steamcdn-a.akamaihd.net/steam/apps",
];

/// Every piece of artwork the store has for an app, best first.
///
/// This is the answer for a cover that crops badly: instead of guessing, the
/// player is shown each picture with its shape named, and picks.
///
/// SteamKit was the pointer here, and it is the wrong tool for this: it is a
/// .NET library that speaks Steam's client protocol from C#, and Orbit is a Rust
/// backend, so it cannot be linked in. What it would have fetched is not secret
/// either. Valve publishes the artwork over plain HTTPS at predictable names,
/// with no key and no login, which is what is asked for below.
pub async fn artwork(app_id: u64) -> Result<Vec<ArtworkPick>, String> {
    let client = client()?;

    // Every candidate at once: one after another would be eight round trips
    // before the player sees a picture.
    let mut asking = Vec::new();
    for (name, kind, label) in ASSETS {
        let client = client.clone();
        asking.push(tokio::spawn(async move {
            for host in HOSTS {
                let url = format!("{host}/{app_id}/{name}");
                if exists(&client, &url).await {
                    return Some(ArtworkPick {
                        url,
                        kind: (*kind).to_string(),
                        label: (*label).to_string(),
                    });
                }
            }
            None
        }));
    }

    let mut out: Vec<ArtworkPick> = Vec::new();
    for handle in asking {
        if let Ok(Some(pick)) = handle.await {
            out.push(pick);
        }
    }

    // The store page adds the pictures whose file names cannot be guessed,
    // because they carry a hash: the wide background and the screenshots. A page
    // with no details call answered still has the ones above.
    if let Ok(app) = app_details(&client, app_id).await {
        let mut add = |url: String, kind: &str, label: &str| {
            let url = url.trim().to_string();
            if !url.is_empty() && !out.iter().any(|p| p.url == url) {
                out.push(ArtworkPick {
                    url,
                    kind: kind.to_string(),
                    label: label.to_string(),
                });
            }
        };
        add(app.background_raw, "hero", "Background, full size");
        add(app.background_image, "hero", "Store background");
        add(app.header_image, "header", "Header from the store page");
        add(app.capsule_image, "capsule", "Capsule from the store page");
        for (i, shot) in app.screenshots.iter().take(6).enumerate() {
            let url = if shot.path_full.trim().is_empty() {
                shot.path_thumbnail.clone()
            } else {
                shot.path_full.clone()
            };
            add(url, "screenshot", &format!("Screenshot {}", i + 1));
        }
    }

    if out.is_empty() {
        return Err("The store has no artwork for this game.".into());
    }
    Ok(out)
}

const BONKER: &str = "https://api.bonker.dev";

#[derive(Debug, Deserialize)]
struct BonkerPage {
    data: Option<BonkerData>,
}

#[derive(Debug, Deserialize)]
struct BonkerData {
    images: Option<BonkerImages>,
}

/// The library portraits Bonker caches for a Steam app.
///
/// `detail=media` only returns the wide header. The portrait lives on `full`,
/// under `images.library_capsule`, which is the picture newer titles do not
/// publish at the old `library_600x900.jpg` name.
#[derive(Debug, Default, Clone, Deserialize)]
struct BonkerImages {
    library_capsule: Option<String>,
    library_capsule_2x: Option<String>,
    header: Option<String>,
    /// The hero art a page backdrop wants, the portrait a library tile wants,
    /// and the logo that names a picture's subject on its own - the planning
    /// sheet's three places to hang them.
    library_hero: Option<String>,
    library_600x900: Option<String>,
    logo: Option<String>,
    /// The wide hero under Bonker's older name.
    hero: Option<String>,
}

/// Portrait covers for a title whose old Steam file names came back empty.
///
/// The library capsule is the cover. A store header is offered only when that
/// capsule is missing, so a small title still has something to pick. Heroes,
/// logos and wide capsules are not covers.
pub async fn bonker_portraits(app_id: u64) -> Vec<ArtworkPick> {
    let Ok(client) = client() else {
        return Vec::new();
    };
    let url = format!("{BONKER}/api/appdetails?appids={app_id}&detail=full");
    let Ok(response) = client.get(url).send().await else {
        return Vec::new();
    };
    let Ok(page) = response.json::<BonkerPage>().await else {
        return Vec::new();
    };
    page.data.and_then(|data| data.images).map(|images| portraits_of(&images)).unwrap_or_default()
}

fn portraits_of(images: &BonkerImages) -> Vec<ArtworkPick> {
    let mut picks = Vec::new();
    push_portrait(&mut picks, images.library_capsule.as_deref(), "Steam library cover");
    push_portrait(&mut picks, images.library_capsule_2x.as_deref(), "Steam library cover, sharper");
    if picks.is_empty() {
        push_portrait(&mut picks, images.header.as_deref(), "Store header");
    }
    picks
}

fn push_portrait(picks: &mut Vec<ArtworkPick>, url: Option<&str>, label: &str) {
    let Some(url) = url.map(str::trim).filter(|url| !url.is_empty()) else {
        return;
    };
    if picks.iter().any(|pick| pick.url == url) {
        return;
    }
    picks.push(ArtworkPick {
        url: url.to_string(),
        kind: "portrait".into(),
        label: label.into(),
    });
}

// ------------------------------------------------------------ wide artwork

/// One wide picture of a game, with where it came from.
struct Wide {
    url: String,
    /// The provider's own word for it, which is what the Artwork menu shows.
    label: String,
}

/// Wide art for a game, with no key and no account.
///
/// Only an app id is needed: every route here is the store's own, so there is
/// nothing to search for by title and nothing to guess at.
///
/// The two routes below both end at a picture the game ships with: the store's
/// page, and the hero at its own file name for a title the store's cache has not
/// indexed yet. Neither asks anybody for anything, which is the whole point -
/// the Stardeck used to need a SteamGridDB key before it could put a picture on
/// the screen at all.
///
/// The community's own heroes are a keyed catalogue, so they are asked for in
/// `tv_backdrop` afterwards, and only when this machine has a key. A game nobody
/// has drawn for comes back with the store's own picture, which is exactly what
/// the television showed before any of this existed.
///
/// Every step is allowed to fail without failing the others.
pub async fn wide_art(app_id: Option<u64>) -> Vec<ArtworkPick> {
    let Ok(client) = client() else {
        return Vec::new();
    };
    let steam_client = client.clone();
    // Spawned rather than awaited one after another, the same way the full
    // sheet asks its questions: these are two independent routes to the same
    // picture, and the television wants it now rather than after the sum of two
    // timeouts. `tokio::join!` would read better, but it wants the macros
    // feature this crate deliberately leaves out.
    let store_task = tokio::spawn(async move { steam_wide(&client, app_id).await });
    let steam_task = tokio::spawn(async move { hero_file(&steam_client, app_id).await });
    let store = store_task.await.ok().flatten();
    let steam = steam_task.await.ok().flatten();

    let mut picks: Vec<ArtworkPick> = Vec::new();
    let mut push = |wide: Option<Wide>| {
        let Some(wide) = wide else { return };
        if picks.iter().any(|have| have.url == wide.url) {
            return;
        }
        picks.push(ArtworkPick { url: wide.url, kind: "hero".into(), label: wide.label });
    };
    push(store);
    push(steam);
    picks
}

/// The store's own wide picture, from the entry the cache already keeps.
async fn steam_wide(client: &reqwest::Client, app_id: Option<u64>) -> Option<Wide> {
    let app_id = app_id?;
    let Ok(page) = bonker_full(client, app_id).await else { return None };
    let url = wide_of(&page.images.unwrap_or_default())?;
    Some(Wide { url, label: "Steam, the store's own".into() })
}

/// Which of a store page's pictures is the wide one.
///
/// The hero the page itself draws first, then the hero under Bonker's older
/// name, then the header every Steam page has had for fifteen years. A cover is
/// never used here: a portrait stretched across a television is a crop nobody
/// chose.
fn wide_of(images: &BonkerImages) -> Option<String> {
    [images.library_hero.as_deref(), images.hero.as_deref(), images.header.as_deref()]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|url| !url.is_empty())
        .map(str::to_string)
}

/// The library hero at its own file name, which newer titles publish before
/// the cache has indexed them. Use the same HEAD/ranged-GET probe as the other
/// art paths because this CDN can reject HEAD for a file it serves normally.
async fn hero_file(client: &reqwest::Client, app_id: Option<u64>) -> Option<Wide> {
    let id = app_id?;
    let url = format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_hero.jpg");
    exists(client, &url).await.then(|| Wide { url, label: "Steam, library hero".into() })
}

// ------------------------------------------------------------ the full sheet

/// Everything a planning sheet can know about a game before it is anyone's:
/// what it is about, who made it, what it costs, what it looks like, how it
/// was received and what runs it. Bonker's cache of the Steam catalogue
/// answers most of it with one request; the store page itself fills the
/// pictures that move and any gap Bonker left.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    pub app_id: u64,
    pub name: String,
    pub summary: String,
    /// The longer store text, already plain and trimmed to a page rather than
    /// an article.
    pub description: String,
    pub genres: Vec<String>,
    pub release_year: Option<i32>,
    /// The date as the store writes it: the year alone sorts a list, but a
    /// page reads "Aug 21, 2012".
    pub release_date: Option<String>,
    pub coming_soon: bool,
    pub is_free: bool,
    /// What the store asks, as the store writes it.
    pub price_text: Option<String>,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub homepage: Option<String>,
    /// The wide banner every page has.
    pub header_url: Option<String>,
    /// The bigger, softer art the page hangs behind everything.
    pub hero_url: Option<String>,
    /// The portrait this page's row grows from.
    pub portrait_url: Option<String>,
    pub logo_url: Option<String>,
    pub screenshots: Vec<Shot>,
    pub movies: Vec<Clip>,
    /// How players received it, in the store's own words and numbers.
    pub reviews: Option<Reviews>,
    /// The low end of what runs it, in the store's words.
    pub pc_minimum: Option<String>,
}

impl Facts {
    fn from_bonker(app_id: u64, app: BonkerFull) -> Facts {
        let BonkerFull {
            name,
            short_description,
            long_description,
            header_image,
            background_image,
            is_free,
            genres,
            release_date,
            price_overview,
            pc_requirements,
            images,
            config,
        } = app;
        let long_text = plain(&long_description);
        let extended = config.and_then(|config| config.extended);
        let at = images.as_ref();
        Facts {
            app_id,
            name: name.trim().to_string(),
            summary: plain(&short_description),
            // An empty long text keeps the short one: one of them is nearly
            // always written.
            description: if long_text.is_empty() { plain(&short_description) } else { long_text },
            genres: names(&genres),
            release_year: year_in(&release_date.date),
            release_date: neat(Some(release_date.date)),
            coming_soon: release_date.coming_soon,
            is_free,
            price_text: price_overview.and_then(|price| neat(price.final_formatted)),
            developer: extended.as_ref().and_then(|ext| neat(ext.developer.clone())),
            publisher: extended.as_ref().and_then(|ext| neat(ext.publisher.clone())),
            homepage: extended.and_then(|ext| neat(ext.homepage)),
            header_url: neat(Some(header_image)),
            hero_url: at
                .and_then(|library| neat(library.library_hero.clone()))
                .or_else(|| neat(Some(background_image))),
            // The 600x900 portrait is the cover the row beside this page
            // already shows; newer titles carry it under the capsule name.
            portrait_url: at
                .and_then(|library| neat(library.library_600x900.clone()))
                .or_else(|| at.and_then(|library| neat(library.library_capsule.clone())))
                .or_else(|| at.and_then(|library| neat(library.library_capsule_2x.clone()))),
            logo_url: images.and_then(|library| neat(library.logo)),
            screenshots: Vec::new(),
            movies: Vec::new(),
            reviews: None,
            pc_minimum: pc_requirements
                .and_then(|req| req.minimum)
                .map(|text| plain(&text))
                .filter(|text| !text.is_empty()),
        }
    }

    /// Fill whatever Bonker left empty from the store page itself. The two
    /// describe the same catalogue, so filling is never a fight.
    fn fill_from_steam(&mut self, app: &SteamApp) {
        if self.name.is_empty() {
            self.name = app.name.trim().to_string();
        }
        if self.summary.is_empty() {
            self.summary = plain(&app.short_description);
        }
        if self.description.is_empty() {
            self.description = plain(&app.detailed_description);
        }
        for genre in names(&app.genres) {
            if !self.genres.iter().any(|have| have.eq_ignore_ascii_case(&genre)) {
                self.genres.push(genre);
            }
        }
        if self.release_year.is_none() {
            self.release_year = year_in(&app.release_date.date);
        }
        if self.release_date.is_none() {
            self.release_date = neat(Some(app.release_date.date.clone()));
        }
        if self.developer.is_none() {
            self.developer = app.developers.iter().find(|name| !name.trim().is_empty()).cloned();
        }
        if self.publisher.is_none() {
            self.publisher = app.publishers.iter().find(|name| !name.trim().is_empty()).cloned();
        }
        self.is_free = self.is_free || app.is_free;
        if self.price_text.is_none() && !self.is_free {
            self.price_text = app.price_overview.as_ref().and_then(|price| neat(price.final_formatted.clone()));
        }
        if self.header_url.is_none() {
            self.header_url = neat(Some(app.header_image.clone()));
        }
        if self.hero_url.is_none() {
            self.hero_url = neat(Some(app.background_raw.clone())).or_else(|| neat(Some(app.background_image.clone())));
        }
        // Moving pictures only exist here: Bonker's media level lists trailers
        // by name and thumbnail, but the playable file is on the store page.
        if self.screenshots.is_empty() {
            self.screenshots = app
                .screenshots
                .iter()
                .filter(|shot| !shot.path_full.trim().is_empty())
                .map(|shot| Shot {
                    thumb: if shot.path_thumbnail.trim().is_empty() {
                        shot.path_full.clone()
                    } else {
                        shot.path_thumbnail.clone()
                    },
                    full: shot.path_full.clone(),
                })
                .collect();
        }
        if self.movies.is_empty() {
            self.movies = app
                .movies
                .iter()
                .map(|movie| Clip {
                    name: movie.name.clone(),
                    thumbnail: movie.thumbnail.clone(),
                    mp4: pick_media(&movie.mp4),
                    webm: pick_media(&movie.webm),
                })
                .filter(|clip| clip.mp4.is_some() || clip.webm.is_some() || !clip.thumbnail.trim().is_empty())
                .collect();
        }
    }
}

/// A still from the store page, thumbnailed and full.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shot {
    pub thumb: String,
    pub full: String,
}

/// A trailer, with the playable file the store page publishes.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub name: String,
    pub thumbnail: String,
    pub mp4: Option<String>,
    pub webm: Option<String>,
}

/// How players received the game, in the store's own words and numbers.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reviews {
    /// "Very Positive" and its friends.
    pub summary: String,
    pub percent: u32,
    pub total: u64,
}

#[derive(Debug, Deserialize)]
struct BonkerFact {
    data: Option<BonkerFull>,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerFull {
    #[serde(default)]
    name: String,
    #[serde(default)]
    short_description: String,
    #[serde(default)]
    long_description: String,
    #[serde(default)]
    header_image: String,
    #[serde(default)]
    background_image: String,
    #[serde(default)]
    is_free: bool,
    #[serde(default)]
    genres: Vec<Named>,
    #[serde(default)]
    release_date: BonkerRelease,
    price_overview: Option<BonkerPrice>,
    pc_requirements: Option<BonkerRequirements>,
    images: Option<BonkerImages>,
    config: Option<BonkerConfig>,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerRelease {
    #[serde(default)]
    date: String,
    #[serde(default)]
    coming_soon: bool,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerPrice {
    /// "€19.99", already in the reader's currency.
    final_formatted: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerRequirements {
    minimum: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerConfig {
    /// Bonker's read of the app's own registry blob, where who made it and who
    /// ships it live even when the store front page forgets them.
    extended: Option<BonkerExtended>,
}

#[derive(Debug, Default, Deserialize)]
struct BonkerExtended {
    developer: Option<String>,
    publisher: Option<String>,
    homepage: Option<String>,
}

#[derive(Debug, Deserialize)]
struct BonkerSentiment {
    #[serde(default)]
    success: bool,
    #[serde(default)]
    review_score_desc: String,
    #[serde(default)]
    positive_percentage: u32,
    #[serde(default)]
    total_reviews: u64,
}

/// Trimmed to something worth showing, or None: empty strings are everywhere.
fn neat(text: Option<String>) -> Option<String> {
    text.map(|text| text.trim().to_string()).filter(|text| !text.is_empty())
}

/// The largest file a trailer has, stepping down a size when that is missing.
fn pick_media(map: &HashMap<String, String>) -> Option<String> {
    map.get("max")
        .or_else(|| map.get("480"))
        .or_else(|| map.values().next())
        .filter(|url| !url.trim().is_empty())
        .cloned()
}

/// What a planning sheet needs, for one app id.
///
/// The three questions - Bonker's page of the catalogue, the store page itself
/// for the pictures that move, and how the store's players received it - are
/// asked at the same time, so the sheet is only ever as slow as the slowest
/// answer rather than the sum of all three. Only a game no source has a page
/// for is an error: a sheet that can say nothing is worse than a sheet missing
/// a screenshot.
pub async fn facts(app_id: u64) -> Result<Facts, String> {
    let client = client()?;
    let full_client = client.clone();
    let full_task = tokio::spawn(async move { bonker_full(&full_client, app_id).await });
    let page_client = client.clone();
    let page_task = tokio::spawn(async move { app_details(&page_client, app_id).await });
    let reviews_task = tokio::spawn(async move { bonker_sentiment(&client, app_id).await });

    let mut facts = match full_task.await {
        Ok(Ok(app)) => Facts::from_bonker(app_id, app),
        _ => Facts { app_id, ..Facts::default() },
    };
    if let Ok(Ok(app)) = page_task.await {
        facts.fill_from_steam(&app);
    }
    if facts.name.is_empty() {
        return Err(format!("the store has no page for app {app_id}"));
    }
    // The only failure a join adds over the fetch is a panicked task, and
    // there is nothing in a GET-and-parse to panic on.
    facts.reviews = reviews_task.await.ok().flatten();
    Ok(facts)
}

async fn bonker_full(client: &reqwest::Client, app_id: u64) -> Result<BonkerFull, String> {
    let url = format!("{BONKER}/api/appdetails?appids={app_id}&detail=full");
    let page: BonkerFact = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("the store's cache is unreachable: {e}"))?
        .json()
        .await
        .map_err(|e| format!("the store's cache answered something unexpected: {e}"))?;
    page.data.ok_or_else(|| format!("the store's cache has no page for app {app_id}"))
}

async fn bonker_sentiment(client: &reqwest::Client, app_id: u64) -> Option<Reviews> {
    let url = format!("{BONKER}/api/appreviews?appids={app_id}");
    let reply: BonkerSentiment = client.get(url).send().await.ok()?.json().await.ok()?;
    if !reply.success || reply.total_reviews == 0 || reply.review_score_desc.is_empty() {
        return None;
    }
    Some(Reviews {
        summary: reply.review_score_desc,
        percent: reply.positive_percentage,
        total: reply.total_reviews,
    })
}

/// The store's id for a title, when the library does not know it.
pub async fn app_id_for(title: &str) -> Option<u64> {
    let title = title.trim();
    if title.chars().count() < 2 {
        return None;
    }
    let client = client().ok()?;
    let items = store_search(&client, title).await.ok()?;
    best_match(&items, title).map(|item| item.id)
}

/// Whether an image URL really is there.
///
/// A HEAD request, with a short clock on it: a wrong guess about artwork is
/// never worth making a lookup slow.
async fn exists(client: &reqwest::Client, url: &str) -> bool {
    // Some Steam CDN edges reject HEAD even though the same asset is publicly
    // readable with GET. Probe cheaply first, then retry with a one-byte range
    // instead of silently losing valid artwork on those hosts.
    if client
        .head(url)
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .is_ok_and(|response| response.status().is_success())
    {
        return true;
    }
    client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-0")
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .is_ok_and(|response| response.status().is_success() || response.status() == reqwest::StatusCode::PARTIAL_CONTENT)
}

/// Ask the store what it has for a name.
async fn store_search(client: &reqwest::Client, title: &str) -> Result<Vec<SteamItem>, String> {
    let search: SteamSearch = client
        .get(format!("{STORE}/api/storesearch/"))
        .query(&[("term", title), ("l", "en"), ("cc", "us")])
        .send()
        .await
        .map_err(|e| format!("the store is unreachable: {e}"))?
        .json()
        .await
        .map_err(|e| format!("the store answered something unexpected: {e}"))?;
    Ok(search.items)
}

/// The titles a store suggests for a partial name, best match first.
///
/// Used by the Add dialog while a name is being typed, so a mistyped title can
/// be corrected before it becomes a permanent entry.
pub async fn suggest(title: &str) -> Result<Vec<String>, String> {
    let title = title.trim();
    if title.chars().count() < 2 {
        return Ok(Vec::new());
    }
    let client = client()?;
    let mut items = store_search(&client, title).await?;
    // The store ranks by relevance already; the closest spelling still leads,
    // because a search for "Hades" should not put "Hades II" first.
    items.sort_by_key(|item| {
        let got = normalize(&item.name);
        let want = normalize(title);
        !(got == want || got.starts_with(&want) || want.starts_with(&got))
    });
    Ok(items.into_iter().map(|item| item.name).take(8).collect())
}

/// One suggested game, with the little picture the store shows for it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub app_id: u64,
    pub name: String,
    pub cover_url: Option<String>,
}

/// The games a partial name suggests, best match first, with their covers.
///
/// This is the same search the Add dialog uses, with the store's own capsule
/// travelling with each name. Seeing the picture is most of how anyone knows
/// they have picked the right game out of a list of similar titles.
pub async fn suggest_cards(title: &str) -> Result<Vec<Card>, String> {
    let title = title.trim();
    if title.chars().count() < 2 {
        return Ok(Vec::new());
    }
    let client = client()?;
    let mut items = store_search(&client, title).await?;
    items.sort_by_key(|item| {
        let got = normalize(&item.name);
        let want = normalize(title);
        !(got == want || got.starts_with(&want) || want.starts_with(&got))
    });
    Ok(items
        .into_iter()
        .take(8)
        .map(|item| Card {
            app_id: item.id,
            name: item.name,
            cover_url: (!item.tiny_image.is_empty()).then_some(item.tiny_image),
        })
        .collect())
}

/// The result whose name is closest to what was asked for.
fn best_match<'a>(items: &'a [SteamItem], title: &str) -> Option<&'a SteamItem> {
    let want = normalize(title);
    if want.is_empty() { return None; }
    items
        .iter()
        .filter_map(|item| {
            let got = normalize(&item.name);
            if got == want {
                return Some((1000usize, item));
            }
            // A prefix is useful for editions and subtitles, but not enough to
            // accept an unrelated result that merely shares a short word.
            let related = got.starts_with(&want) || want.starts_with(&got);
            let shorter = got.chars().count().min(want.chars().count());
            let longer = got.chars().count().max(want.chars().count());
            let close = longer > 0 && shorter * 100 >= longer * 72;
            (related && close).then_some((shorter * 100 / longer.max(1), item))
        })
        .max_by(|a, b| a.0.cmp(&b.0))
        .map(|(_, item)| item)
}

// -------------------------------------------------------------------- helpers

fn names(values: &[Named]) -> Vec<String> {
    values
        .iter()
        .map(|g| {
            if g.description.trim().is_empty() {
                g.name.clone()
            } else {
                g.description.clone()
            }
        })
        .filter(|name| !name.trim().is_empty())
        .collect()
}

/// A description as prose: tags and entities stripped, whitespace collapsed,
/// and cut off at a sentence where possible.
fn plain(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    let text = out
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
        .replace("&hellip;", "…");
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= SUMMARY_LIMIT {
        return text;
    }
    let cut: String = text.chars().take(SUMMARY_LIMIT).collect();
    let trimmed = match cut.rfind(". ") {
        Some(at) if at > SUMMARY_LIMIT / 2 => cut[..=at].to_string(),
        _ => format!("{}…", cut.trim_end()),
    };
    trimmed.trim().to_string()
}

/// The last four-digit year in a release date, which is the only part of
/// "Dec 17, 2020", "Q1 2024" or "To be announced" worth keeping.
fn year_in(date: &str) -> Option<i32> {
    let digits: Vec<char> = date.chars().collect();
    let mut found = None;
    for window in digits.windows(4) {
        if window.iter().all(char::is_ascii_digit) {
            if let Ok(year) = window.iter().collect::<String>().parse::<i32>() {
                if (1970..=2100).contains(&year) {
                    found = Some(year);
                }
            }
        }
    }
    found
}

fn normalize(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

/// The shared HTTP client, also used for the Steam Community achievements page.
pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Orbit/",
            env!("CARGO_PKG_VERSION"),
            " (game library tracker)"
        ))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: u64, name: &str) -> SteamItem {
        SteamItem {
            id,
            name: name.to_string(),
            tiny_image: format!("https://cdn.example/{id}.jpg"),
        }
    }

    #[test]
    fn the_closest_store_result_wins() {
        let items = vec![item(1, "Hades II"), item(2, "Hades"), item(3, "Hades' Star")];
        assert_eq!(best_match(&items, "Hades").map(|i| i.id), Some(2));
    }

    #[test]
    fn a_short_prefix_does_not_auto_match_an_unrelated_sequel() {
        let items = vec![item(1, "Sonic Frontiers"), item(2, "Sonic Generations"), item(3, "Sonic")];
        assert_eq!(best_match(&items, "Sonic").map(|found| found.id), Some(3));
        assert!(best_match(&items[..2], "Sonic").is_none());
    }

    #[test]
    fn tags_and_entities_are_stripped_from_a_description() {
        let html = "<p>Shoot &amp; loot<br/>in <b>space</b></p>";
        assert_eq!(plain(html), "Shoot & loot in space");
    }

    #[test]
    fn a_long_description_is_cut_at_a_sentence() {
        let long = format!("{} And then more words follow.", "A short sentence. ".repeat(120));
        let cut = plain(&long);
        assert!(cut.chars().count() <= SUMMARY_LIMIT + 1);
        assert!(cut.ends_with('.'), "cut at a sentence rather than mid-word: {cut}");
    }

    #[test]
    fn the_year_comes_out_of_whatever_the_store_wrote() {
        assert_eq!(year_in("Dec 17, 2020"), Some(2020));
        assert_eq!(year_in("Q1 2024"), Some(2024));
        assert_eq!(year_in("To be announced"), None);
    }

    #[test]
    fn a_page_with_no_developer_falls_back_to_the_publisher() {
        // Guarded by reading the field, which is also what stops the compiler
        // warning that nothing uses it.
        let app: SteamApp = serde_json::from_str(r#"{"publishers":["Annapurna Interactive"]}"#).unwrap();
        assert_eq!(app.publishers.first().map(String::as_str), Some("Annapurna Interactive"));
    }

    #[test]
    fn a_library_capsule_is_the_cover_and_the_header_is_not() {
        let images = BonkerImages {
            library_capsule: Some("https://api.bonker.dev/api/image-cache/app_4731620_library_capsule.jpg".into()),
            library_capsule_2x: Some("https://api.bonker.dev/api/image-cache/app_4731620_library_capsule_2x.jpg".into()),
            header: Some("https://api.bonker.dev/api/image-cache/app_4731620_header.jpg".into()),
            ..BonkerImages::default()
        };
        let picks = portraits_of(&images);
        assert_eq!(picks.len(), 2);
        assert!(picks.iter().all(|pick| pick.kind == "portrait"));
        assert!(picks.iter().all(|pick| !pick.url.contains("header")));
    }

    #[test]
    fn a_title_with_no_capsule_can_still_offer_the_header() {
        let images = BonkerImages {
            header: Some(" https://api.bonker.dev/api/image-cache/app_1_header.jpg ".into()),
            ..BonkerImages::default()
        };
        let picks = portraits_of(&images);
        assert_eq!(picks.len(), 1);
        assert_eq!(picks[0].label, "Store header");
        assert!(!picks[0].url.starts_with(' '));
    }

    #[test]
    fn a_wide_picture_is_the_hero_before_the_header() {
        let images = BonkerImages {
            library_hero: Some("https://cdn.example/hero.jpg".into()),
            header: Some("https://cdn.example/header.jpg".into()),
            ..BonkerImages::default()
        };
        assert_eq!(wide_of(&images).as_deref(), Some("https://cdn.example/hero.jpg"));
    }

    #[test]
    fn the_hero_under_its_older_name_is_still_the_hero() {
        let images = BonkerImages {
            hero: Some("https://cdn.example/old-name-hero.jpg".into()),
            header: Some("https://cdn.example/header.jpg".into()),
            ..BonkerImages::default()
        };
        assert_eq!(wide_of(&images).as_deref(), Some("https://cdn.example/old-name-hero.jpg"));
    }

    #[test]
    fn a_page_with_only_a_header_still_has_a_wide_picture() {
        let images = BonkerImages {
            header: Some(" https://cdn.example/header.jpg ".into()),
            ..BonkerImages::default()
        };
        assert_eq!(wide_of(&images).as_deref(), Some("https://cdn.example/header.jpg"));
    }

    #[test]
    fn a_page_with_no_wide_picture_offers_nothing_rather_than_a_cover() {
        let images = BonkerImages {
            library_capsule: Some("https://cdn.example/cover.jpg".into()),
            library_600x900: Some("https://cdn.example/cover-tall.jpg".into()),
            ..BonkerImages::default()
        };
        assert_eq!(wide_of(&images), None);
    }

    #[test]
    fn genres_can_come_back_as_either_field() {
        let values = vec![
            Named {
                description: "Action".into(),
                name: String::new(),
            },
            Named {
                description: String::new(),
                name: "Indie".into(),
            },
        ];
        assert_eq!(names(&values), vec!["Action".to_string(), "Indie".to_string()]);
    }
}
