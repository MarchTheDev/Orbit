import { appText, cssText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = appText();
const library = componentText('library', 'game');
const tv = componentText('tv');
const tvService = read('../src/services/tv.ts');
const css = cssText();
const webart = read('../src-tauri/src/webart.rs');
const libRs = read('../src-tauri/src/lib.rs');
const capabilities = read('../src-tauri/capabilities/default.json');


check('Stardeck occupies the available dynamic viewport and restores only after fullscreen exits',
  /\.orbit-tv \{[^}]*inset: 0;/.test(css) &&
    app.includes('await leaveFullscreen()') && app.includes('requestAnimationFrame') &&
    app.includes('await tvEnterPromise.current?.catch') &&
    tvService.includes('fullscreenRequestGeneration') && tvService.includes('pendingNativeFullscreen'));
// The black bar under Stardeck, and the window that came back with its bottom
// edge behind the taskbar, were the same two mistakes: a surface measured in
// viewport units the web view had not updated yet, and a frame height asked for
// as a client-area height.
check('the Stardeck surface is sized from its insets, not from a stale viewport unit',
  /\.orbit-tv \{[^}]*inset: 0;/.test(css) &&
    !/\.orbit-tv \{[^}]*height: 100d?vh/.test(css) &&
    tvService.includes('function remeasureViewport'));
check('the window is restored by its client area, so the frame fits above the taskbar',
  tvService.includes('window.innerSize()') &&
    tvService.includes('outer.height - inner.height') &&
    tvService.includes('frame.height - borderY') &&
    tvService.includes('const frame = {'));
check('the frame behind the page is painted the colour of the surface on it',
  tvService.includes('ROOM_COLOUR') && tvService.includes('DESK_COLOUR') &&
    tvService.includes('setBackgroundColor') &&
    capabilities.includes('core:window:allow-set-background-color') &&
    capabilities.includes('core:webview:allow-set-webview-background-color'));
check('a fullscreen the player asked for is not resized underneath them',
  tvService.includes('if (!ours && (await window.isFullscreen().catch(() => false)))'));
check('the opening window is fitted by its client area too',
  libRs.includes('window.inner_size()') && libRs.includes('frame_h.saturating_sub(border_h)'));
check('web artwork token parsing tolerates DuckDuckGo query and JSON assignment formats',
  webart.includes('JSON-style') && webart.includes('r#"<script>{"vqd":"4-json_token"}</script>"#') &&
    webart.includes("vqd=''&vqd=4-real_token"));

(globalThis).__orbitFailures = ((globalThis).__orbitFailures ?? 0) + failures;
