/**
 * Run the checks in this folder.
 *
 * The app's own modules are TypeScript, and Node will not read those straight
 * out of the tree, so the test file is bundled first and then run. esbuild comes
 * with Vite, which is already a dependency, so this adds nothing to install.
 */
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// Written inside the project, so that `import 'jsdom'` in the bundle finds the
// copy that is installed here rather than looking next to a temporary folder.
// Each run has its own, so several files can be checked at the same time.
const dir = `.test-build-${process.pid}`;
mkdirSync(dir, { recursive: true });
const checks = [
  'tests/shutter.test.mjs',
  'tests/roms.test.mjs',
  'tests/pad-map.test.mjs',
  'tests/sync.test.mjs',
  'tests/appearance.test.mjs',
  'tests/add-game-platforms.test.mjs',
  'tests/favorite-star.test.mjs',
  'tests/settings.test.mjs',
  'tests/markdown.test.mjs',
  'tests/markdownInput.test.mjs',
  'tests/playtime.test.mjs',
  'tests/movedGamePaths.test.mjs',
  'tests/move-job.test.mjs',
  'tests/session-error.test.mjs',
  'tests/storage-open.test.mjs',
  'tests/startup-diagnostic.test.mjs',
  'tests/reader.test.mjs',
  'tests/editor.test.mjs',
  'tests/drive-scan.test.mjs',
  'tests/gameTitle.test.mjs',
  'tests/launcherGame.test.mjs',
  'tests/library-membership.test.mjs',
  'tests/journal-behavior.test.mjs',
  'tests/steam.test.mjs',
  'tests/artwork-fallback.test.mjs',
  'tests/updates.test.mjs',
  'tests/version.test.mjs',
  'tests/x11-entry.test.mjs',
  'tests/linux-overlay-disabled.test.mjs',
  'tests/audio-deps.test.mjs',
  'tests/hover-tint.test.mjs',
  'tests/sound-default.test.mjs',
  'tests/launchers.test.mjs',
  'tests/launcher-path.test.mjs',
  'tests/idle-animations.test.mjs',
  'tests/places.test.mjs',
  'tests/overlay-toast.test.mjs',
  'tests/overlay-layout-reset.test.mjs',
  'tests/capture-pipeline.test.mjs',
  'tests/capture-feedback.test.mjs',
  'tests/custom-themes.test.mjs',
  'tests/reorder.test.mjs',
  'tests/pad-nav.test.mjs',
  'tests/plan-dialog.test.mjs',
  'tests/plan-cache.test.mjs',
  'tests/hltb-extra.test.mjs',
  'tests/requirements.test.mjs',
  'tests/tv-mode.test.mjs',
  'tests/shell-render.test.mjs',
  'tests/capture-paths.test.mjs',
  'tests/shortcuts.test.mjs',
  'tests/shortcut-editor.test.mjs',
  'tests/proton.test.mjs',
  'tests/pad-devices.test.mjs',
  'tests/polish-round2.test.mjs',
  'tests/polish-round3.test.mjs',
  'tests/polish-round4.test.mjs',
  'tests/polish-round5.test.mjs',
  'tests/polish-round6.test.mjs',
  'tests/polish-round7.test.mjs',
  'tests/polish-round8.test.mjs',
  'tests/polish-round9.test.mjs',
  'tests/polish-round10.test.mjs',
  'tests/polish-round11.test.mjs',
  'tests/polish-round12.test.mjs',
  'tests/stardeck-regressions.test.mjs',
  'tests/metadata-fields.test.mjs',
  'tests/library-query.test.mjs',
  'tests/page-data.test.mjs',
  'tests/settings-search.test.mjs',
];

// `npm test -- tv-mode editor` runs only those files.
const wanted = process.argv.slice(2);
const chosen = wanted.length ? checks.filter((file) => wanted.some((name) => file.includes(name))) : checks;

/** Vite writes the version in at build time; here a fixed one will do. */
const version = {
  name: 'version',
  setup(plugin) {
    plugin.onResolve({ filter: /^virtual:orbit-version$/ }, () => ({ path: 'version', namespace: 'version' }));
    plugin.onLoad({ filter: /.*/, namespace: 'version' }, () => ({ contents: 'export const APP_VERSION = "0.0.0-test";' }));
  },
};

async function run(file) {
  const out = path.join(dir, path.basename(file).replace('.test.mjs', '.mjs'));
  await build({
    entryPoints: [file],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    // Left to Node, so the bundle finds the copies installed here.
    // `esbuild` too: one check builds the app again to render it, and a
    // bundled esbuild cannot require `fs` at run time.
    external: ['jsdom', 'react', 'react-dom', 'react-dom/server', 'lucide-react', 'esbuild'],
    jsx: 'automatic',
    logLevel: 'silent',
    plugins: [version],
  });
  await import(pathToFileURL(path.resolve(out)).href);
}

try {
  for (const file of chosen) {
    try {
      await run(file);
    } catch (error) {
      // A file that cannot start is one failure, not the end of the run.
      globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + 1;
      console.error(`  FAIL ${file}: ${error?.message ?? error}`);
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Each check file adds to this rather than exiting on its own, so one failing
// file cannot stop the next one from being looked at.
const failed = globalThis.__orbitFailures ?? 0;
console.log(failed === 0 ? '\nevery check passed' : `\n${failed} check(s) failed`);
process.exit(failed === 0 ? 0 : 1);
