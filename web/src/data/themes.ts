import type { Theme } from '../types';
import { ORBIT_BRAND } from './brand';
export type { Theme } from '../types';

// `nebula` is the default and keeps its id so a saved choice survives upgrades.
// Its palette is Orbit's current look; the lime one it had before is `orbital`.
export const THEMES: Theme[] = [
  {
    id: ORBIT_BRAND.themeId,
    name: ORBIT_BRAND.name,
    bg: ORBIT_BRAND.bg,
    panel: ORBIT_BRAND.panel,
    panel2: ORBIT_BRAND.panel2,
    border: ORBIT_BRAND.border,
    text: ORBIT_BRAND.text,
    muted: ORBIT_BRAND.muted,
    accent: ORBIT_BRAND.accent,
    accent2: ORBIT_BRAND.accent2,
    onAccent: ORBIT_BRAND.onAccent,
  },
  { id: 'daylight', name: 'Daylight', bg: '#ffffff', panel: '#f3f2ef', panel2: '#ecebe8', border: '#dcdad5', text: '#1b1a1d', muted: '#65626a', accent: '#d63d14', accent2: '#a3541f', onAccent: '#ffffff' },
  { id: 'orbital', name: 'Orbital', bg: '#0a0b0d', panel: '#111214', panel2: '#181a1d', border: '#26282d', text: '#f2f3f5', muted: '#8d9097', accent: '#d3f36b', accent2: '#63c9d6', onAccent: '#141a06' },
  { id: 'eclipse', name: 'Eclipse', bg: '#09090b', panel: '#131316', panel2: '#1c1c21', border: '#2a2a31', text: '#f4f4f5', muted: '#a1a1aa', accent: '#f59e0b', accent2: '#ef4444', onAccent: '#1c1206' },
  // Rubellite follows Eclipse's dark, restrained surfaces with a ruby-pink accent.
  { id: 'rubellite', name: 'Rubellite', bg: '#100a11', panel: '#191019', panel2: '#241722', border: '#3c2938', text: '#f8edf5', muted: '#ad93a7', accent: '#d85b83', accent2: '#9f5baf' },
  { id: 'mars', name: 'Mars', bg: '#140a08', panel: '#22110d', panel2: '#2f1913', border: '#4a2a20', text: '#fff1ec', muted: '#c9a092', accent: '#f97316', accent2: '#e11d48' },
  { id: 'emerald', name: 'Emerald', bg: '#03130f', panel: '#082019', panel2: '#0d2f24', border: '#154536', text: '#e7fff7', muted: '#87b8a7', accent: '#10b981', accent2: '#34d399', onAccent: '#03231a' },
  { id: 'lunar', name: 'Lunar (Light)', bg: '#eef0f6', panel: '#ffffff', panel2: '#f4f5fa', border: '#dcdfea', text: '#151827', muted: '#636a85', accent: '#4f46e5', accent2: '#0ea5e9' },
  { id: 'starlight', name: 'Starlight', bg: '#09121f', panel: '#101d30', panel2: '#192a42', border: '#2a4260', text: '#e8f2ff', muted: '#91a8c4', accent: '#60a5fa', accent2: '#a78bfa' },
  { id: 'rose-quasar', name: 'Rose Quasar', bg: '#1a0c18', panel: '#261326', panel2: '#381c35', border: '#59304f', text: '#fff0fa', muted: '#c29bb7', accent: '#f472b6', accent2: '#fb7185' },
  { id: 'solar-flare', name: 'Solar Flare', bg: '#171208', panel: '#241b0c', panel2: '#35270f', border: '#58431c', text: '#fff4d7', muted: '#c7b58b', accent: '#facc15', accent2: '#fb923c', onAccent: '#2b1b05' },
];

/** Orbit Sans ships with the app and the rest are on the system, so nothing is downloaded. */
export const FONTS = [
  { id: 'system', name: 'Orbit Sans', stack: '"Sofia Sans Variable", ui-sans-serif, system-ui, sans-serif', sample: 'Narrow titles, open text' },
  { id: 'rounded', name: 'Rounded', stack: '"Trebuchet MS", "Segoe UI", sans-serif', sample: 'Soft and friendly' },
  { id: 'serif', name: 'Editorial', stack: 'Georgia, Cambria, "Times New Roman", serif', sample: 'A book-like feel' },
  { id: 'mono', name: 'Terminal', stack: '"SFMono-Regular", Consolas, "Liberation Mono", monospace', sample: 'Compact and technical' },
  { id: 'humanist', name: 'Humanist', stack: 'Verdana, Geneva, sans-serif', sample: 'Roomy, screen-friendly letterforms' },
  { id: 'book', name: 'Book', stack: '"Palatino Linotype", "Book Antiqua", Palatino, serif', sample: 'A little more character' },
] as const;

/** Built-in and saved player themes, with built-ins kept first. */
export function themesFor(custom: Theme[] = []): Theme[] {
  return [...THEMES, ...custom.filter((theme) => !THEMES.some((builtIn) => builtIn.id === theme.id))];
}

/** The theme, by id, with Nebula as the answer for anything unknown. */
export function themeById(id: string, custom: Theme[] = []): Theme {
  return themesFor(custom).find((item) => item.id === id) ?? THEMES[0];
}

/**
 * The colours of a theme as plain hex, for the native card. That window is
 * drawn by Rust, which cannot read a CSS variable, so it is handed the same
 * palette the page uses.
 */
export function nativePalette(id: string, custom: Theme[] = []): { panel: string; text: string; muted: string; accent: string } {
  const theme = themeById(id, custom);
  return { panel: theme.panel, text: theme.text, muted: theme.muted, accent: theme.accent };
}

function relativeLuminance(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0;
  const channels = [0, 2, 4].map((offset) => Number.parseInt(clean.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

export function applyTheme(id: string, custom: Theme[] = []) {
  const t = themeById(id, custom);
  const r = document.documentElement.style;
  r.setProperty('--c-bg', t.bg);
  r.setProperty('--c-panel', t.panel);
  r.setProperty('--c-panel2', t.panel2);
  r.setProperty('--c-border', t.border);
  r.setProperty('--c-text', t.text);
  r.setProperty('--c-muted', t.muted);
  r.setProperty('--c-accent', t.accent);
  r.setProperty('--c-accent2', t.accent2);
  // Read by every button that sits on the accent: computed from luminance when
  // the theme did not supply an explicit ink, so bright accents never draw white text.
  const computedOnAccent = relativeLuminance(t.accent) > 0.42 ? '#14161a' : '#ffffff';
  r.setProperty('--c-on-accent', t.onAccent ?? computedOnAccent);
}

/**
 * Liquid glass, on or off.
 *
 * One class on the root and the rest is in index.css: every surface that opts in
 * is given a translucent panel, a hairline of light along its top edge and a
 * backdrop blur, and the window itself is given a slow wash of the theme's two
 * signals to have something worth blurring. It is a class rather than a set of
 * inline variables so a theme change does not have to reapply it, and so Linux
 * can refuse it in one rule.
 */
export function applyGlass(on: boolean) {
  document.documentElement.classList.toggle('orbit-glass', on);
}

export function applyFont(id: string) {
  const font = FONTS.find((candidate) => candidate.id === id) ?? FONTS[0];
  document.documentElement.style.setProperty('--font-sans', font.stack);
  // The narrow title face belongs to Orbit Sans. Any other choice is used throughout.
  if (font.id === 'system') document.documentElement.style.removeProperty('--font-title');
  else document.documentElement.style.setProperty('--font-title', font.stack);
}
