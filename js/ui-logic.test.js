const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    MODE_ALIASES,
    MODES,
    handoffCompareFromLasts,
    handoffLastsFromDeal,
    migrateHistoryEntry,
    resolveMode,
} = require('./ui-logic.js');

describe('mode aliases', () => {
    it('defaults unknown hashes to null and maps legacy names', () => {
        assert.equal(resolveMode('compare'), 'compare');
        assert.equal(resolveMode('#portion'), 'breakdown');
        assert.equal(resolveMode('value'), 'compare');
        assert.equal(resolveMode('stash'), 'lasts');
        assert.equal(resolveMode('nope'), null);
        assert.deepEqual(MODES, ['breakdown', 'convert', 'compare', 'lasts']);
        assert.equal(MODE_ALIASES.portion, 'breakdown');
    });
});

describe('history migration', () => {
    it('restores a legacy ounces-only row as breakdown', () => {
        const entry = migrateHistoryEntry({ ounces: 1, grams: 28 });
        assert.equal(entry.mode, 'breakdown');
        assert.equal(entry.inputs.amount, 1);
        assert.equal(entry.inputs.unit, 'oz');
    });

    it('promotes a saved Value row into Compare option A', () => {
        const entry = migrateHistoryEntry({
            mode: 'value',
            inputs: { price: 40, amount: 3.5, unit: 'eighth', thcPercent: 22 },
        });
        assert.equal(entry.mode, 'compare');
        assert.equal(entry.inputs.left.price, 40);
        assert.equal(entry.inputs.left.amount, 3.5);
        assert.equal(entry.inputs.right, null);
    });

    it('turns stash $/g into a total paid for Lasts', () => {
        const entry = migrateHistoryEntry({
            mode: 'stash',
            inputs: { amount: 7, unit: 'g', pricePerGram: 12, dailyGrams: 0.5 },
        });
        assert.equal(entry.mode, 'lasts');
        assert.equal(entry.inputs.totalPaid, 84);
    });
});

describe('handoffs', () => {
    it('moves a compare deal into Lasts as total paid', () => {
        const lasts = handoffLastsFromDeal({ price: 40, amount: 3.5, unit: 'eighth' });
        assert.deepEqual(lasts, { amount: 3.5, unit: 'eighth', totalPaid: 40 });
    });

    it('moves Lasts back into Compare option A', () => {
        const compare = handoffCompareFromLasts({ totalPaid: 40, amount: 3.5, unit: 'g' });
        assert.equal(compare.left.price, 40);
        assert.equal(compare.right, null);
    });
});

describe('html smoke', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

    it('ships consumer modes and a static manifest link', () => {
        assert.match(html, /id="tab-breakdown"/);
        assert.match(html, /id="tab-compare"/);
        assert.ok(html.indexOf('id="tab-breakdown"') < html.indexOf('id="tab-compare"'));
        assert.match(html, /1 oz = 28 g/);
        assert.match(html, /id="tape"/);
        assert.match(html, /Instrument\+Serif/);
        assert.match(html, /id="tab-lasts"/);
        assert.match(html, /id="bagPrefSeg"/);
        assert.match(html, /id="paperToggle"/);
        assert.match(html, /id="lookToggle"/);
        assert.match(html, /id="lookList"/);
        assert.match(html, /id="fx"/);
        assert.match(html, /look-' \+ look/);
        assert.match(html, /rel="manifest"/);
        assert.match(html, />Save</);
        assert.match(html, /class="more"/);
        assert.doesNotMatch(html, /id="tapeRange"/);
        assert.doesNotMatch(html, /id="ozChip"/);
        assert.doesNotMatch(html, /Dispensary Scale/);
        assert.doesNotMatch(html, /Scale · Breakdown/);
        assert.doesNotMatch(html, /bags you’d actually sell/);
    });

    it('does not send typed amounts to analytics', () => {
        assert.doesNotMatch(app, /input_amount/);
        assert.doesNotMatch(app, /result_amount/);
        assert.match(app, /calculator_used/);
        assert.match(app, /preferredCombinations/);
        assert.match(app, /bindTape/);
        assert.match(app, /LOOKS/);
        assert.match(app, /TETROMINOES/);
        assert.match(app, /MATRIX_GLYPHS/);
        assert.match(app, /theme_mode/);
        assert.doesNotMatch(app, /ticket__icon/);
    });

    it('ships crawl files and a search-oriented title', () => {
        const robots = fs.readFileSync(path.join(__dirname, '..', 'robots.txt'), 'utf8');
        const sitemap = fs.readFileSync(path.join(__dirname, '..', 'sitemap.xml'), 'utf8');
        assert.match(robots, /Sitemap: https:\/\/www\.budmath\.com\/sitemap\.xml/);
        assert.match(sitemap, /https:\/\/www\.budmath\.com\//);
        assert.match(html, /Weed Calculator/);
        assert.match(html, /FAQPage/);
        assert.match(html, /rel="canonical"/);
        assert.match(html, /How many grams are in an eighth/);
    });

    it('ships paper toggle and fun looks', () => {
        const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
        assert.match(css, /:root\.look-acid/);
        assert.match(css, /:root\.look-tetris/);
        assert.match(css, /:root\.look-matrix/);
        assert.match(css, /acid-rain/);
        assert.match(app, /applyLook/);
        assert.match(html, /id="tetrisPad"/);
        assert.match(app, /nudgeLive/);
        assert.match(app, /nextSpawnWait/);
        assert.doesNotMatch(html, /Simpsons/);
        assert.doesNotMatch(html, /Kush/);
        assert.doesNotMatch(css, /look-simpsons/);
        assert.doesNotMatch(css, /look-kush/);
        assert.doesNotMatch(html, /id="lookSelect"/);
        assert.doesNotMatch(html, /id="darkModeToggle"/);
        assert.doesNotMatch(html, /id="themeToggle"/);
    });

    it('ships a 512 icon and social share image', () => {
        const icon = fs.statSync(path.join(__dirname, '..', 'icon-512.png'));
        const share = fs.statSync(path.join(__dirname, '..', 'budmath-social-share.png'));
        const manifest = fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8');
        assert.ok(icon.size > 0);
        assert.ok(share.size > 0);
        assert.match(manifest, /512x512/);
        assert.match(manifest, /icon-512\.png/);
    });
});
