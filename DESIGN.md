# muniee design contract

Art direction: a visible ruled grid in which filled cells carry data. Reference for the visual system only
(ruled cells, primary-colour fills, black on white, large quiet headings): https://primer.com. Do not copy
its copy, logo, photography, illustrations or typeface. muniee keeps its own name, μ mark and lowercase voice.

## The one idea
The layout is the instrument. A page is a set of cells divided by 1px ink rules. A cell filled with colour
always means something. Nothing is coloured for decoration, except the μ tile in the header.

## Colour roles (fixed meanings, all apps)
| Token | Light | Dark | Meaning |
|---|---|---|---|
| --paper | #ffffff | #111110 | page |
| --ink | #0b0b0b | #f4f3ef | text and rules |
| --ink-2 | #55534e | #a9a69d | secondary text (at least 4.5:1 on paper) |
| --rule | var(--ink) | #4a4843 | 1px grid rules |
| --rule-soft | #d9d7d0 | #2b2a27 | rules inside a data grid |
| --blue | #2f6fed | #6d9bff | now, focus, selection |
| --yellow | #ffd42e | #e6bd1f | working hours, daytime |
| --orange | #ff6a2b | #ff8450 | an event: a cron run, a clock change |
| --green | #0fa968 | #35c78a | overlap, success |
| --red | #c62828 | #ff7b72 | error text and error rules only |
Text on yellow, orange and green fills is #0b0b0b. Text on blue is #ffffff in light, #0b0b0b in dark.
Colour never carries meaning alone: pair it with a label, a glyph, or a pattern. An empty or
not-applicable cell shows a single diagonal hairline.

## Type
Satoshi (already self-hosted): 400, 500, 700. Data uses the mono stack with tabular numerals.
Page title clamp(2rem, 5vw, 3.5rem)/1.02, 700, -0.03em. Section heading 1.25rem/1.2, 700.
Body 1rem/1.5. Data 0.875rem to 1.5rem mono. Nothing below 0.75rem. No uppercase tracking labels,
no `// comment` section labels, no eyebrow text above headings.

## Layout
- 12 columns, max width 1280px, full-bleed rules. Cells share borders: never a double rule, never a gap
  with a floating card in it.
- Corners are square, except inputs and buttons at 2px. No shadows, gradients, blur, glow or dashed borders.
- The tool is in the first viewport on desktop and phone. A title and one line of copy, then the input.
- 320px wide works with no page scroll sideways. Wide data grids scroll inside their own cell with the
  row labels sticky. Touch targets are at least 44px.

## Header and footer (shared)
Header: one ruled row. μ tile (blue fill) | site name | the other tools as cells, the current one marked with
an ink underline | search cell showing the shortcut | theme toggle. Phone: μ, name, menu button, theme; the
menu opens as a ruled list.
Footer: one ruled row with the privacy line and source link.

## Controls
Button: 1px ink border on paper, ink fill on hover and press. One primary per view: ink fill, paper text.
Input: 1px ink border, mono, 48px tall, label above. Focus: 2px blue outline, 2px offset, on everything.
Segmented control: cells sharing borders, selected is ink fill. Every control has default, hover,
focus-visible, pressed, disabled and, where it can happen, error and copied states.

## Motion
Only feedback: 120ms colour changes, and a filled cell may wipe in over 160ms when data changes. None of it
under prefers-reduced-motion. No entrance animations, no font cycling, no blinking cursor.

## Accessibility
WCAG 2.2 AA. Data grids are real tables or role=grid with headers and arrow-key movement. Live results use
aria-live=polite and announce the result, not every keystroke. Everything works by keyboard.
