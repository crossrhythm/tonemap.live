# Note View: note names that fit narrow balloons and ribbons

Date: 2026-12-21. Status: built in `beta-451.html` and `index.html`; iOS and Android to follow with Note Names.
Oracle: `tests/note-view-names.test.cjs` (sizing) and `tests/note-names.test.cjs` (two-line grid label).

## Why

Long names (Соль♭, Sol♯) spilled out of short balloons or were cut to "С…". The code
counted every balloon as at least 1.8 radii wide, though the shortest is about 1 radius,
and it never shrank a name below 70% before cutting it.

## Approaches

1. **Fit the name to the real width (picked, with the glow and second line below).**
   Balloon widths stay true to note length. Alone, it made short Соль♭ about 7px.
2. Widen short notes. Rejected: short notes would look longer than they were.
3. Fit, plus slightly wider short balloons. Not needed once 1 had the glow and second line.

## Design

- A name starts as large as its note allows and grows with it, up to today's size
  (0.8 × the balloon radius). The size never jumps down as a note is held.
- It stays just inside the border: 86% of a balloon's width, or a ribbon's width less 3px.
  (The first build let names reach the border's outer edge; Jeremy found that too tight.)
- When it does not fit, its letters narrow first, to no less than 80% of their width, and
  only then does the size drop. That keeps short names taller and easier to read.
- Beside a name of more than one letter, ♯ is placed by its inked shape, as ♭ already was,
  so its wide built-in margins do not use up the balloon.
- Balloon text gets the soft black glow ribbons already have, in **both** themes, because
  the text is white in both.
- In a tight balloon the ♯ or ♭ moves to a second line, if that makes the name larger.
  Stacked names are capped at 0.45 × the radius so that time, name, accidental and cents
  all fit; time and cents move outward a little. Once a single line can be that large, the
  accidental returns to its place beside the name. Ribbons always use two lines.
- "…" is used only when a name does not fit at 7px, narrowed.
- One-letter names (English) keep their size and position; in balloons they gain the glow.
- All balloon shapes are drawn before any text, so a neighbour never covers a name.

## Grid view

The same narrowing applies in the grid (Jeremy, 2026-12-21). When the grid fits its labels
to their cells, a label that is too wide narrows its letters first (to 80%), then shrinks.
Rather than drop below 75% of full size, it moves its ♯ or ♭ **and its octave number** to a
second line, in that order in every script, so the name has the first line to itself (Jeremy,
2026-12-21). It stays on one line if the row is too short for two. The smallest size is 60%
(about 8px on a phone; it was 70%); past that the name ends in "…". Fitted labels keep about 2px clear of the
cell's lines, two-line ones at least 1px. When fitting
starts is unchanged, so English and roomy windows look exactly as before.

This replaces the 70% rule under "Label width" in `2026-12-16-note-names-design.md`. The
large active-note readout is unchanged.
