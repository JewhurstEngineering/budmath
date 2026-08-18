# BudMath

Personal buying math at [budmath.com](https://www.budmath.com): split a leftover amount, convert retail units, compare $/g, and see how long a buy lasts.

Hosted on GitHub Pages. There is **no build step** — the live site is the files in this repo. Math stays in the browser. Analytics only count which tool you used, not the numbers you typed.

## Tools

- **Breakdown** — type or tap a weight, pick a bag size (eighth / quarter / half / oz). Combos fill that size first, then leftover into smaller bags and prerolls. Drag the ounce tape to refine. Default mode (`#breakdown`; `#portion` still works).
- **Convert** — grams, oz, eighths, quarters, halves, pounds
- **Compare** — two prices side by side as $/g (optional label THC → theoretical $/mg)
- **Lasts** — days remaining from what you paid and daily grams

US menus round **1 oz = 28 g** (not 28.35). Eighth 3.5 g · quarter 7 g · half 14 g · ounce 28 g.

## Looks

**Day / Night** is paper. **Look** is a separate dropdown:

- **Plain** — cream tape editorial (Instrument Serif + JetBrains Mono)
- **Acid** — blotter rain, chromatic type, rainbow tape
- **Tetris** — pieces stack and clear in the background. **Play** opens a D-pad (one slow piece you can steer until three-quarters down)
- **Matrix** — falling glyphs, slower columns

Paper and look persist in `localStorage` (`paper`, `look`). Older `theme` / `darkMode` keys still migrate.

## Run locally

Open `index.html` in a browser. No build, no local server required.

On GitHub Pages the same files are served over HTTPS. Hash modes: `#breakdown`, `#convert`, `#compare`, `#lasts`. Older links (`#portion`, `#value`, `#stash`) still resolve.

## Tests

Math and UI smoke checks use Node’s built-in runner. No install required.

```bash
npm test
```

## Stack

- Static HTML, CSS, vanilla JS (classic scripts, so `file://` and GitHub Pages both work)
- `localStorage` for paper, look, bag size, preroll size, and the last five saved results
- Optional PWA shell (`manifest.json` + `sw.js`), network-first so updates land
- Made with care by [JamesWare.dev](https://jamesware.dev)
