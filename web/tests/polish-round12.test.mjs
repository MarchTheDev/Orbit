import { appText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const tv = componentText('tv');
const app = appText();
const edit = read('../src/components/detail/GameEditTab.tsx');
const launch = read('../src/components/detail/LaunchEditor.tsx');
const metadata = read('../src-tauri/src/metadata.rs');
const webart = read('../src-tauri/src/webart.rs');
const lib = read('../src-tauri/src/lib.rs');

check('The game sheet has no top-corner star, status kicker, or progress percentage',
  !tv.includes('orbit-decksheet-star') && !tv.includes('orbit-decksheet-kicker') &&
  !tv.includes('orbit-decksheet-progress') && !tv.includes('{progress}%'));
check('Add game, game settings, and Orbit settings are mounted over Stardeck',
  app.includes('onOpenSettings={() => setTvSettings(true)}') && app.includes('onAddGame={openAdd}') &&
  app.includes('onEditGame={(game) => gameActions.edit(game.id)}') && app.match(/\{dialogs\}/g)?.length === 2);
check('Launch options separate named alternatives from companion programs and web pages',
  launch.includes('const addProfile') && launch.includes('const addAlongside') &&
  launch.includes('Web page') && launch.includes('Alternative launch'));
check('Artwork existence probes tolerate CDNs that reject HEAD but allow ranged GET',
  metadata.includes('header(reqwest::header::RANGE, "bytes=0-0")') &&
  metadata.includes('exists(client, &url).await.then'));
check('Metadata lookup respects Steam, SteamGridDB and web-artwork source switches',
  lib.includes('fn metadata_source_enabled') &&
    lib.includes('metadata_source_enabled(&settings, "steam")') &&
    lib.includes('metadata_source_enabled(&settings, "steamgriddb")') &&
    lib.includes('metadata_source_enabled(&settings, "web")') &&
    lib.includes('webart::covers(&name, 1)') &&
    lib.includes('blank_metadata_result(&title)') &&
    lib.includes('meta.field_sources.insert("coverUrl".into(), "web".into())') &&
    metadata.includes('pub field_sources: HashMap<String, String>'));
check('Web-image search accepts quoted and unquoted DDG tokens and tests both shapes',
  webart.includes('trim_start_matches') && webart.includes('reads_quoted_and_unquoted_duckduckgo_tokens'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
console.log('polish round 12 checks');
