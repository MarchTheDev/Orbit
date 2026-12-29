# Orbit design notes

Orbit is a shelf of game boxes in a dark graphite room. The covers and the
artwork on a game's own page carry the colour. Everything around them is quiet.

## Rules

- **The accent is rare.** It marks Play, what is running, keyboard and
  controller focus, and a chosen theme or font. Buttons, icons, borders and
  selected rows are neutral.
- **One signature.** The story ring shows how much of a game's main story has
  been played: small and neutral on the shelf, larger and lit on a game's page.
- **One layer of chrome.** The top bar shows the five places. A place with
  several rooms shows their names as its title. There is never a second menu.
- **Every theme works.** Use the variables below, never a fixed colour, except
  for error red and text placed on artwork.
- **Light on animation.** Short colour changes on hover, no movement, and
  nothing that loops unless something is happening.
- **Linux gets the same look** without backdrop blur.

## Places

| Place | Rooms |
| --- | --- |
| Library | Views: All games, Playing, Favorites, Hidden, and saved ones |
| Plan | Backlog |
| Activity | Overview, Sessions, Journal, Album |
| Storage | Disk, Saves |
| Settings | |

The list lives in `web/src/data/places.ts`. The controller's shoulder buttons
walk every room in that order.

## Tokens

Themes set `--c-bg`, `--c-panel`, `--c-panel2`, `--c-border`, `--c-text`,
`--c-muted`, `--c-accent`, `--c-accent2` and `--c-on-accent`. The shared steps
are made from them in `web/src/styles/kit.css`:

| Token | Use |
| --- | --- |
| `--hairline` | Dividers and frames |
| `--hairline-strong` | Hovered frames |
| `--raise` | Hovered or resting control |
| `--raise-strong` | Pressed, selected or solid control |
| `--page-x` | Page gutter: 32 px, or 16 px in a narrow window |

## Type and space

- The player's chosen font. Weights 400 to 600, sentence case, no wide tracking.
- 20 px titles, 15 px section headings, 13 to 14 px text, 12 px readings.
- Numbers use tabular figures.
- Spacing sits on a 4 px grid. Controls are 32 px high, Play is 44 px.
- Corners: 8 px controls, 12 px panels and menus.

## Styles

`web/src/index.css` only imports the files in `web/src/styles`, and their order
matters: later files win. New screens use `kit.css` first. A screen's own rules
go in the file named after it.
