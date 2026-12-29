# Orbit design notes

Orbit is a player's own shelf and logbook. Titles are set narrow and large, the
way a name runs down the spine of a game box, and the covers carry the colour.
Everything around them is quiet.

## Rules

- **Nothing is hidden a level deeper.** Every page has its own name in the
  sidebar, in three groups: Browse, Track and Manage.
- **The accent is rare.** It marks Play, what is running, keyboard and
  controller focus, and one bar in a chart. Buttons, icons, switches and
  selected rows are neutral.
- **Home answers one question.** "How long have you got?" turns the time a
  player has into games that fit it.
- **Lines, not boxes.** Settings, details and lists are rows split by a
  hairline. A filled surface is for something you can press or drag.
- **Every theme works.** Use the variables below, never a fixed colour, except
  for error red and text placed on artwork.
- **Light on animation.** Short colour changes, and nothing that loops unless
  something is happening.
- **Linux gets the same look** without backdrop blur.

## Pages

| Group | Pages |
| --- | --- |
| Browse | Home, Library |
| Track | Backlog, Releases, Journal, Sessions, Statistics, Album |
| Manage | Storage, Saves, Launchers |
| Below them | Settings, TV mode |

The list lives in `web/src/data/places.ts`. The controller's shoulder buttons
walk every page in that order. A page's components are in the folder of the
same name under `web/src/components`.

## Tokens

Themes set `--c-bg`, `--c-panel`, `--c-panel2`, `--c-border`, `--c-text`,
`--c-muted`, `--c-accent`, `--c-accent2` and `--c-on-accent`. The shared steps
are made from them in `web/src/styles/kit.css`:

| Token | Use |
| --- | --- |
| `--hairline`, `--hairline-strong` | Dividers and frames |
| `--raise` | A resting or hovered control |
| `--raise-strong` | A pressed, selected or solid control |
| `--page-x` | Page gutter |
| `--font-title` | Titles |

## Type and space

- Titles and section names use Sofia Sans Extra Condensed at 700. Text uses the
  font the player chose, at 400 to 600. Sentence case, no wide tracking.
- 15 px text, 13 to 14 px for what matters less. Nothing smaller.
- Numbers use tabular figures.
- Spacing sits on a 4 px grid. Controls are 36 px high.
- Corners: 8 px controls, 12 px dialogs and menus.

## Words

- Say what a control does, in the words a player would use.
- A button names its action, without an ellipsis or an exclamation mark.
- An empty page says what will be there and how to start.

## Styles

`web/src/index.css` only imports the files in `web/src/styles`, and their order
matters: later files win. New screens use `kit.css` first. A screen's own rules
go in the file named after it.
