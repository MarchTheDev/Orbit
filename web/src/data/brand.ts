/**
 * Orbit's own colours, in one place.
 *
 * The interface is drawn from CSS variables and the theme list; the application
 * icon is a file that has to be rendered before any of that exists. These are
 * the values both of them are made from, so the mark on the desktop and the
 * room behind the library can never drift apart.
 *
 * The room is a warm graphite, like the shell of a console, with one vermilion
 * accent. The accent marks Play, a selection and the time dial. Everything else
 * is neutral, so the covers carry the colour.
 */
export const ORBIT_BRAND = {
  /** The default theme's id, kept because a saved choice has to survive. */
  themeId: 'nebula',
  name: 'Cartridge',
  bg: '#1a191c',
  panel: '#232226',
  panel2: '#2b2a2f',
  border: '#3a383e',
  text: '#f1efec',
  muted: '#a9a6ad',
  /** Vermilion, the one loud colour in the room. */
  accent: '#ff6238',
  /** Pale steel, for a second series in a chart. */
  accent2: '#9db7c9',
  /** Read on top of the accent, which is bright enough to need dark ink. */
  onAccent: '#1d0a04',
} as const;

/**
 * The icon's own drawing colours.
 *
 * A desktop icon is small and often on a bright dock, so it is not inverted
 * the way the in-app mark is. The plate is the graphite of the window with a
 * lime glow behind it, and the mark on it is the dark that a lit surface would
 * leave - which is the one arrangement of these two colours that still reads at
 * 16 pixels on a white taskbar and on a black one.
 */
export const ORBIT_ICON = {
  plateFrom: '#1b1d22',
  plateTo: '#08090b',
  /** The glow behind the mark is the signal itself, not a warmer cousin of it. */
  glow: '#d3f36b',
  /** The mark is the signal itself, warmed towards white at its upper edge. */
  inkFrom: '#f4ffd6',
  inkTo: '#cded63',
} as const;
