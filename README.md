# BudMath

Personal buying math at [budmath.com](https://www.budmath.com): which option is the better buy, how much is it, and how long will it last.

Hosted on GitHub Pages. There is **no build step** — the live site is the files in this repo.

## Tools

- **Breakdown** — split an amount into bag sizes and prerolls
- **Convert** — grams, oz, eighths, quarters, halves, pounds (28 g/oz retail)
- **Compare** — two prices side by side as $/g (optional label THC → theoretical $/mg)
- **Lasts** — days remaining from what you paid and daily grams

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
- `localStorage` for theme, preroll size, and the last five saved results
- Optional PWA shell (`manifest.json` + `sw.js`), network-first so updates land
