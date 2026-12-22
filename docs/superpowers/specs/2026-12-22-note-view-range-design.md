# Note View edges and gaps, and the 9-octave grid

Date: 2026-12-22. Status: built in `beta-451.html` and `index.html` (Load Image is Pro only).
From iOS 1.3 (`../tonemap-ios/docs/RELEASE-1.3.md`, #64 to #69), adapted where the web differs.
Oracle: `tests/note-view-layout.test.cjs`.

## Approaches

1. **One shared layout for both styles (picked).** One pure function places every note, the
   live one included; the scroll width and the drawing both read its result.
2. Patch the gap and width rules in each of the four places that repeated them. Rejected:
   they had already drifted (4 s in Ribbons, 4 × radius in Balloons).

## Rules

- **Grid:** up to 9 octaves. The top row may start as high as B8, so a fully expanded grid
  always reaches B8. Rows Start With only moves the grid up from C0, so with a start other
  than C the top row runs past B8. Defaults and saved ranges are unchanged. Load Image keeps
  its 8 rows in the octaves it used before (top row no higher than C8).
- **Notes outside C0–B8** take no room in Note View and get no line. They stay stored: a
  transposition change can bring them back. (iOS also makes room for notes up to the top of
  the expanded grid. Our Note View never goes past B8, so that would leave blank gaps.)
- **Notes outside the current range** keep their room. Once less than 3px of one shows, a
  line replaces it: 3px tall, rounded, 1.5px from the edge, half the note's width, centered
  on it, in `--note-view-outline-color`. Same in both styles.
- **Rests:** 20 ms = 1px, ignored up to 50 ms, never wider than 150px (3 s). Balloons also
  keep their 4 × radius cap.
- **Right edge:** the newest note ends 10px from it in both styles. The view scrolls before
  it draws, so a new note is never a frame late.
- **Note size** depends on the window height only (height / 48, radius 25 to 80px), never on
  the range. It used to follow the space between pitch lines, so narrowing the range zoomed
  the view sideways: below 2.5 octaves in a 750px window, below 4 in a 1200px one. iOS still
  sizes by the range; its phone screens are too short for it to show much.
- **Hold to repeat** (Note View only): first repeat at 0.4 s, then 6 semitones a second. A tap
  is one semitone; letting go after a hold adds nothing. It ends on release, at the limit,
  when the pointer leaves or is cancelled, when the window loses focus, or on leaving Note
  View. The grid is rebuilt only when it has to change to cover Note View.
- **Range alert:** in Note View the + buttons glow for notes outside Note View's own range,
  not the grid's, so the glow and the lines agree.

Unchanged: changing the grid range resets both ends of Note View to the grid.
