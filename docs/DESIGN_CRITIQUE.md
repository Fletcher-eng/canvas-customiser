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

Filled in by Task 5 below, after the new screenshots were taken and looked at.
