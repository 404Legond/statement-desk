# UI craft brief — Statement Desk (modern Intuit Platform)

Owner: work fully autonomous. Match current QBO Home quality (reference: screenshots/qbo-modern-reference.png). Not classic green-bar. Not AI slop.

## What’s wrong now (be honest)
1. **Greeting** is centered and anonymous; QBO left-aligns “Good afternoon …” with personality.
2. **App carousel** uses small pills; QBO uses larger icon tiles with clearer color coding and more breathing room.
3. **Too many competing CTAs**: carousel + feed links + create outline pills + cash-flow “Add income” = noise. QBO separates hubs / feed / create cleanly.
4. **Card hierarchy** is flat — feed cards and cash-flow card compete; QBO has clear primary widgets.
5. **Empty / uneven vertical rhythm** — large gaps then cramped clusters; content max-width feels arbitrary.
6. **Sample chip** still steals focus above the greeting.
7. **Icons** are generic circles; QBO uses distinctive flat geometric iconography.
8. **Ledger** still needs table column rhythm, header weight, and shell padding parity with Home.
9. **Import** drop zone + skeleton + rail need alignment to same card radius/shadow system.
10. **Sidebar** must never truncate labels; active state subtle; Create is primary affordance.

## Design system (lock these)
- Page bg: soft gray `#F4F5F8`
- Surface: `#FFFFFF`, border `#E3E6EA`, radius **12px** cards / **999** pills / **8px** controls
- Shadow: `0 1px 2px rgba(57,58,61,.06)` only
- Type: system-ui stack; greeting **32/700**; section **16/600**; body **14/400**; meta **12.5** muted `#6B6C72`
- Accent: navy `#393A3D` text; link blue `#0077C5`; success green `#2CA01C`; warn amber `#C27700`
- Sidebar: **96px** wide, icon 24 + label 11px, no mid-word clip
- Content: max-width **1280px**, horizontal pad **32**, vertical section gap **24** (not 12 then 40)

## Priority order
P0 shell + Home rhythm vs reference
P1 Ledger table craft
P2 Import / Categories / Export parity
P3 micro-interactions (hover, focus, saved)

## Rules
- Local-only privacy unchanged
- Brand: Statement Desk / SD only
- No purple gradients, emoji chrome, stock art, fake AI copy
- Plan → implement → screenshot → iterate
