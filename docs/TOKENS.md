# Design tokens (src/styles/tokens.css)

Use tokens, never raw values, in component CSS.

- **Spacing:** `--sd-space-1..8` = 4/8/12/16/24/32/40/48. Section gap `--sd-section-gap` (24).
- **Controls:** `--sd-control-h-sm` 24, `--sd-control-h` 32, `--sd-control-h-lg` 40; table rows `--sd-row-h` 36.
- **Type:** sizes `--sd-text-xs..2xl` (12/13/14/16/24/32); `--sd-leading-tight` for headings, `--sd-leading` body; weights `--sd-weight-*`; caps headers use `--sd-tracking-caps`.
- **Color:** ink / ink-secondary / ink-muted (AA 4.5:1) / ink-disabled; accent green for primary actions only; link blue; income/expense/warn/danger/info each with a `-bg`.
- **Borders:** `--sd-border`, `--sd-border-strong`, `--sd-border-focus`, `--sd-border-invalid` (set `aria-invalid="true"` and it applies globally).
- **Elevation:** `--sd-elev-0` flat, `-1` card, `-2` menu/popover, `-3` dialog.
- **States:** `--sd-hover-bg`, `--sd-pressed-bg`, `--sd-selected-bg/-border`, `--sd-review-bg` (Needs review rows), `--sd-disabled-opacity` (applied globally to disabled controls).
- **Layers:** `--sd-z-sticky` 10 < nav 20 < menu 100 < dialog 200 < toast 300.
- **Focus:** `:focus-visible` outline globally; inputs use `--sd-focus-ring`. Never remove focus without a replacement.
- **Money:** tabular digits are on for the whole body; use `.sd-num` / `td.num` for right-aligned amounts.
- **Motion:** `--sd-duration` 120ms + `--sd-ease`; all motion is cut under `prefers-reduced-motion`.
