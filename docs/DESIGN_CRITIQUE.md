# Design critique: the widgets before and after Stage 10

Written before any Stage 10 change, from screenshots of the mock Canvas dashboard (not the real Canvas) at device scale 2, light and dark: the Top band starter, the Right rail starter, every widget alone, Customise mode and the options widgets panel. The judge is a calm, minimal product designer: one accent colour, colour only where it means something, generous space, few borders, quiet shadows, motion you barely notice. What the eye finds in the pictures counts, not what the code meant.

## What is loud or busy, most important first

1. **Urgency is said three times.** Next due draws a coloured ring, a pulsing dot inside it and a filled coloured chip for every row, so a list of three items shows six coloured shapes. "45m" and "3h 10m" are filled amber chips. Fix: rings off by default; a filled chip only for overdue (red) and due today (amber); everything later is plain muted text.
2. **The To do row carries five decorations.** A tick box, a tinted kind icon tile, a course dot, a filled due chip and the points. Under a "Today" heading every row again says "Today" in an amber chip, and the heading has its own coloured count bubble. Fix: kind icons in muted colour with no tile; the due chip is plain text unless overdue or today; group counts in muted text; each part can be switched off in Fine tune.
3. **Every header shouts.** A tinted accent tile behind the icon, a 3 pixel accent stripe across the top, and an accent tinted "4 open" pill. Four widgets give four blue stripes and four blue tiles before any content. Fix: a small title, one line icon in the muted text colour, no stripe, no tinted bar, the count as muted text.
4. **Surfaces have four effects at once.** A gradient from surface to raised surface, an inset top highlight, a layered two part shadow and a border. Fix: solid surface, one soft shadow, no border, 12 pixel radius, a little more padding.
5. **Course cards are cards inside a card.** Each has a gradient colour swatch with a decorative circle, its own shadow and border inside the widget's shadow and border. Fix: a flat colour band, a hairline edge, no circle, no inner shadow.
6. **Small capitals everywhere.** "GOOD NIGHT", "OVERDUE", "TODAY", "THIS WEEK", "BIOLOGY EXAM" are uppercase with letter spacing. Together they read as shouting. Fix: sentence case, small, semi bold, muted.
7. **Motion never rests.** Widgets rise in one after another, numbers count up, rings drain, the clock dot ticks every second, today dots pulse and loading lines shimmer. Fix: the new default motion is calm: a short fade on entrance, no loops, no pulses, no count up, hover only deepens the shadow a little. Full keeps the old richness; off is still.
8. **Links disagree.** Next due underlines its titles in link blue; To do shows the same titles bold without underline. Fix: titles in the text colour, underlined only on hover or focus, everywhere.
9. **The clock is mostly empty.** The time floats in the middle with the greeting far above it and an accent progress bar at the bottom. Fix: greeting, time and date stacked together, the day bar in a muted tint.
10. **Dark mode makes the chips glare.** Bright red and orange filled pills on a near black surface are the loudest thing on the page. Fix: the same rule as light, so only overdue and today keep a chip.
11. **Customise mode is crowded but fine.** Four tool buttons crowd the title on a narrow widget; the Add widget tile is a heavy accent dashed box. Fix: a lighter dashed line in the border colour.
12. **The options panel is a flat list of selects** with a drawn mock instead of a real widget, and no way to pick a whole look. Fix: a Widget look group first (five looks and a live sample drawn with the real widget styles), then Fine tune sections, each collapsed with a one line description.

## Bugs found while looking

* The Countdown number is cut off in a 3 column widget ("5d 6h 53r").
* The GPA table in a narrow widget breaks course names letter by letter ("Biolog y").
* The Agenda timeline dot overlaps the start of the time ("o1:37 AM").

## What changed

Checked against new screenshots at device scale 1, light and dark, over three rounds (`docs/screens`).

1. **Urgency once.** Rings are off by default. Due times are plain muted words unless overdue (red chip) or due today (amber chip). In To do the row chips are gone in the quiet style, because the group heading already says Overdue or Today. Vivid, or Due times set to Coloured chips, brings them back.
2. **Quieter To do rows.** Kind icons are a muted line icon with no tile, and in a narrow To do they are left out unless icons are coloured chips, so a lone icon never sits on a line of its own. Group counts are muted text. Due chips, points, course dots, kind icons and group counts each have their own switch in Fine tune.
3. **Headers.** Title only: a small title and one muted line icon, no stripe, no tinted bar, the count as muted words. Full bar, Hidden until you point at it, coloured chips and the stripe are in Fine tune and in Vivid.
4. **Surfaces.** One soft shadow, no border, 12 pixel corners (Round was 16) and a solid surface. The gradient and inset highlight only come with the Soft gradient switch.
5. **Course cards.** A flat colour band and a hairline edge; the circle and the gloss only come with the Soft gradient switch.
6. **Sentence case** labels everywhere ("Good night", "Overdue", "This week").
7. **Motion.** The new default level is Calm: a short fade when widgets appear, nothing else. No count up, no draining rings, no pulsing dot, no shimmer. Full keeps every 9C animation, Off is still, and the system reduced motion setting always wins. Each animation has its own switch.
8. **Links.** Titles are in the text colour everywhere and underlined only on hover or focus.
9. **Clock.** Greeting, time and date stay together and centred without ever running under the title row; the time is at most 48 pixels; the date wraps evenly; the day bar is a muted line; the dot only shows with the Soft gradient switch.
10. **Dark mode** follows the same rules, so it has two chips at most per list.
11. **Customise mode**: the Add widget tile uses a lighter dashed line. The tools still take the room of the title on a narrow widget (unchanged, noted below).
12. **Options.** The widgets section starts with Widget look: five look cards, a live sample drawn with the real widget styles, Reset, Export and Import look. Fine tune follows as eight collapsed sections (Header, Surface, Colour, Text, To do, Clock, Rail, Motion), each with one line saying what it changes, with labels and controls in two tidy columns.

Bugs fixed: the Countdown number now shrinks to fit; GPA course names break only between words; the Agenda dot no longer covers the time. Also found and fixed while looking: the To do tick box now takes a 24 pixel click (it is still drawn at 20), so a row scrolled half under the title row no longer crowds the Customise tools.

Still not perfect: in Cosy with large text a long course name pushes the time onto its own line starting with the separator dot, and in Customise mode a narrow widget's title is cut to a few letters by the four tools.
