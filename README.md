# BudMath

Counter-first dispensary calculator at [budmath.com](https://www.budmath.com).

Hosted on GitHub Pages. There is **no build step** — the live site is the files in this repo.

## Tools

- **Portion** — leftover flower into ounces, halves, quarters, eighths, and prerolls (28 g/oz retail)
- **Convert** — bidirectional grams, oz, eighths, quarters, halves, pounds
- **Value** — price per gram, optional flower $/mg from THC %
- **Stash** — total cost, cost per ounce, days remaining

## Run locally

Open `index.html` in a browser. No build, no local server required.

On GitHub Pages the same files are served over HTTPS. Hash modes: `#portion`, `#convert`, `#value`, `#stash`.

## Tests

Math is covered with Node’s built-in runner. No install required.

```bash
npm test
```

## Stack

- Static HTML, CSS, vanilla JS (classic scripts, so `file://` and GitHub Pages both work)
- `localStorage` for theme, preroll size, and the last five reads
- Optional PWA shell (`manifest.json` + `sw.js`)
