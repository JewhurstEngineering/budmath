const {
    BAG_PREF_LABELS,
    BAG_PREFS,
    DEFAULT_BAG_PREF,
    DEFAULT_PREROLL_GRAMS,
    MODES,
    PREROLL_SIZES,
    UNITS,
    UNIT_ORDER,
    compareDeals,
    convertAll,
    formatAmount,
    formatMoney,
    handoffCompareFromLasts,
    handoffLastsFromDeal,
    maxUnits,
    migrateHistoryEntry,
    preferredCombinations,
    resolveMode,
    stashStats,
    toGrams,
    validateThc,
    pushGTMEvent,
} = window.BudMath;

const HISTORY_KEY = 'calculationHistory';
const PREROLL_KEY = 'prerollGrams';
const BAG_PREF_KEY = 'preferredBag';
const BREAKDOWN_UNIT_KEY = 'portionUnit';
const MODE_LABELS = {
    compare: 'Compare',
    convert: 'Convert',
    breakdown: 'Breakdown',
    lasts: 'Lasts',
};
const MODE_TAGS = {
    compare: 'Scale · Compare',
    convert: 'Scale · Convert',
    breakdown: 'Scale · Breakdown',
    lasts: 'Scale · Lasts',
};
const MODE_TITLES = {
    breakdown: 'BudMath — Weed Calculator: Eighths, Ounces & $/g',
    convert: 'BudMath — Convert Eighths, Ounces & Grams',
    compare: 'BudMath — Compare Cannabis Price per Gram',
    lasts: 'BudMath — How Long Will This Last?',
};

const els = {};
let mode = 'breakdown';
let breakdownUnit = 'oz';
let prerollGrams = DEFAULT_PREROLL_GRAMS;
let preferredBag = DEFAULT_BAG_PREF;
let liveTimer = 0;
let lastHandoff = null;

function $(id) {
    return document.getElementById(id);
}

function debounceLive() {
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => render({ save: false }), 150);
}

function parseNumber(value) {
    if (value === '' || value === null || value === undefined) return null;
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : NaN;
}

function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    els.darkModeToggle.setAttribute('aria-pressed', String(isDark));
    localStorage.setItem('darkMode', isDark ? 'enabled' : 'disabled');
    const theme = document.querySelector('meta[name="theme-color"]');
    if (theme) theme.setAttribute('content', isDark ? '#1b1f1c' : '#b7ae97');
}

function initTheme() {
    const isDark = localStorage.getItem('darkMode') !== 'disabled';
    applyTheme(isDark);
    els.darkModeToggle.addEventListener('click', () => {
        const next = !document.documentElement.classList.contains('dark');
        applyTheme(next);
        pushGTMEvent('theme_change', { theme_mode: next ? 'dark' : 'light' });
    });
}

function setSegment(container, attr, value) {
    container.querySelectorAll('.seg__btn').forEach((btn) => {
        const selected = btn.getAttribute(attr) === String(value);
        btn.setAttribute('aria-pressed', String(selected));
    });
}

function setMode(next, { updateHash = true } = {}) {
    const resolved = resolveMode(next) || 'breakdown';
    mode = resolved;
    if (updateHash && location.hash.replace('#', '') !== resolved) {
        history.replaceState(null, '', `#${resolved}`);
    }

    els.modeTabs.querySelectorAll('[role="tab"]').forEach((tab) => {
        const selected = tab.dataset.mode === resolved;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
    });

    document.querySelectorAll('[data-panel]').forEach((panel) => {
        const active = panel.dataset.panel === resolved;
        panel.hidden = !active;
        panel.classList.toggle('hidden', !active);
        panel.querySelectorAll('input, select, textarea, button').forEach((control) => {
            control.disabled = !active;
        });
    });

    els.brandTag.textContent = MODE_TAGS[resolved];
    document.title = MODE_TITLES[resolved] || MODE_TITLES.breakdown;
    els.result.classList.add('hidden');
    lastHandoff = null;
    if (els.lcdContent) render({ save: false });
}

function showReceipt(html, { settle = true } = {}) {
    els.lcdContent.innerHTML = html;
    els.result.classList.remove('hidden', 'lcd--error');
    if (settle && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        els.result.classList.remove('settle');
        void els.result.offsetWidth;
        els.result.classList.add('settle');
    }
}

function showInvalid(message) {
    els.lcdContent.innerHTML = `
        <div class="lcd__reading lcd__reading--error">Check the numbers</div>
        <p class="lcd__hint">${message}</p>`;
    els.result.classList.remove('hidden');
    els.result.classList.add('lcd--error');
    pushGTMEvent('calculation_error', { error_type: 'invalid_input', calculator_type: mode });
}

function plural(count, singular, pluralForm) {
    return `${count} ${count === 1 ? singular : (pluralForm || `${singular}s`)}`;
}

function skuIcon(viewBox, d, evenodd) {
    const rule = evenodd ? ' fill-rule="evenodd"' : '';
    return `<svg viewBox="${viewBox}" fill="currentColor"${rule} aria-hidden="true"><path d="${d}"/></svg>`;
}

// Font Awesome Free 6.5.1 solid glyphs (CC BY 4.0): scale-balanced, cannabis, jar, joint.
const SCALE_BALANCED = skuIcon('0 0 640 512', 'M384 32H512c17.7 0 32 14.3 32 32s-14.3 32-32 32H398.4c-5.2 25.8-22.9 47.1-46.4 57.3V448H512c17.7 0 32 14.3 32 32s-14.3 32-32 32H320 128c-17.7 0-32-14.3-32-32s14.3-32 32-32H288V153.3c-23.5-10.3-41.2-31.6-46.4-57.3H128c-17.7 0-32-14.3-32-32s14.3-32 32-32H256c14.6-19.4 37.8-32 64-32s49.4 12.6 64 32zm55.6 288H584.4L512 195.8 439.6 320zM512 416c-62.9 0-115.2-34-126-78.9c-2.6-11 1-22.3 6.7-32.1l95.2-163.2c5-8.6 14.2-13.8 24.1-13.8s19.1 5.3 24.1 13.8l95.2 163.2c5.7 9.8 9.3 21.1 6.7 32.1C627.2 382 574.9 416 512 416zM126.8 195.8L54.4 320H199.3L126.8 195.8zM.9 337.1c-2.6-11 1-22.3 6.7-32.1l95.2-163.2c5-8.6 14.2-13.8 24.1-13.8s19.1 5.3 24.1 13.8l95.2 163.2c5.7 9.8 9.3 21.1 6.7 32.1C242 382 189.7 416 126.8 416S11.7 382 .9 337.1z');
const FLOWER_JAR = skuIcon('0 0 320 512', 'M32 32C32 14.3 46.3 0 64 0H256c17.7 0 32 14.3 32 32s-14.3 32-32 32H64C46.3 64 32 49.7 32 32zM0 160c0-35.3 28.7-64 64-64H256c35.3 0 64 28.7 64 64V448c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V160zm96 64c-17.7 0-32 14.3-32 32v96c0 17.7 14.3 32 32 32H224c17.7 0 32-14.3 32-32V256c0-17.7-14.3-32-32-32H96z', true);
const CANNABIS = skuIcon('0 0 512 512', 'M256 0c5.3 0 10.3 2.7 13.3 7.1c15.8 23.5 36.7 63.7 49.2 109c7.2 26.4 11.8 55.2 10.4 84c11.5-8.8 23.7-16.7 35.8-23.6c41-23.3 84.4-36.9 112.2-42.5c5.2-1 10.7 .6 14.4 4.4s5.4 9.2 4.4 14.5c-5.6 27.7-19.3 70.9-42.7 111.7c-9.1 15.9-19.9 31.7-32.4 46.3c27.8 6.6 52.4 17.3 67.2 25.5c5.1 2.8 8.2 8.2 8.2 14s-3.2 11.2-8.2 14c-15.2 8.4-40.9 19.5-69.8 26.1c-20.2 4.6-42.9 7.2-65.2 4.6l8.3 33.1c1.5 6.1-.6 12.4-5.5 16.4s-11.6 4.6-17.2 1.9L280 417.2V488c0 13.3-10.7 24-24 24s-24-10.7-24-24V417.2l-58.5 29.1c-5.6 2.8-12.3 2.1-17.2-1.9s-7-10.3-5.5-16.4l8.3-33.1c-22.2 2.6-45 0-65.2-4.6c-28.9-6.6-54.6-17.6-69.8-26.1c-5.1-2.8-8.2-8.2-8.2-14s3.2-11.2 8.2-14c14.8-8.2 39.4-18.8 67.2-25.5C78.9 296.3 68.1 280.5 59 264.6c-23.4-40.8-37.1-84-42.7-111.7c-1.1-5.2 .6-10.7 4.4-14.5s9.2-5.4 14.4-4.4c27.9 5.5 71.2 19.2 112.2 42.5c12.1 6.9 24.3 14.7 35.8 23.6c-1.4-28.7 3.1-57.6 10.4-84c12.5-45.3 33.4-85.5 49.2-109c3-4.4 8-7.1 13.3-7.1z');
const JOINT = skuIcon('0 0 640 512', 'M448 32c0-17.7-14.3-32-32-32s-32 14.3-32 32V43c0 55.2 21.9 108.1 60.9 147.1l21 21c9 9 14.1 21.2 14.1 33.9v11c0 17.7 14.3 32 32 32s32-14.3 32-32V245c0-29.7-11.8-58.2-32.8-79.2l-21-21C463.2 117.8 448 81.2 448 43V32zM576 256c0 17.7 14.3 32 32 32s32-14.3 32-32V245c0-55.2-21.9-108.1-60.9-147.1l-21-21c-9-9-14.1-21.2-14.1-33.9V32c0-17.7-14.3-32-32-32s-32 14.3-32 32V43c0 29.7 11.8 58.2 32.8 79.2l21 21c27 27 42.2 63.6 42.2 101.8v11zM229.8 360c-4.7-2.3-10-2.7-15.2-2c-37.8 5.6-75.2 14.3-106.9 22.8C81.3 388 58.3 395.1 42 400.4c-8.2 2.7-14.7 4.9-19.2 6.5c-2.3 .8-4 1.4-5.2 1.8l-1.3 .5C6.8 412.5 0 421.4 0 432s6.8 19.5 16.3 22.7l1.3 .5c1.2 .4 3 1.1 5.2 1.8c4.5 1.6 11 3.8 19.2 6.5c16.3 5.4 39.2 12.5 65.7 19.6C160.3 497.3 228.8 512 288 512h67.3c4.1 0 6.3-5.1 3.6-8.3L256.5 380.8c-7.4-8.9-16.5-15.9-26.7-20.8zM445 512h19 51.3c4.1 0 6.3-5.1 3.6-8.3L416.5 380.8C401.3 362.5 378.8 352 355 352H336 288c-1.1 0-2.3 0-3.4 0c-4.1 0-6.2 5.1-3.5 8.3L383.5 483.2C398.7 501.5 421.2 512 445 512zm-3.9-151.7L543.5 483.2c14.6 17.5 35.9 27.9 58.6 28.7c21.1-1.1 37.9-18.6 37.9-39.9V392c0-22.1-17.9-40-40-40H444.7c-4.1 0-6.3 5.1-3.6 8.3z');

const SKU_ICONS = {
    ounces: SCALE_BALANCED,
    halves: SCALE_BALANCED,
    quarters: FLOWER_JAR,
    eighths: CANNABIS,
    prerolls: JOINT,
};

function comboLines(combo) {
    const lines = [];
    if (combo.ounces) lines.push({ sku: 'ounces', unit: 'oz', text: plural(combo.ounces, 'ounce') });
    if (combo.halves) lines.push({ sku: 'halves', unit: 'half', text: plural(combo.halves, 'half', 'halves') });
    if (combo.quarters) lines.push({ sku: 'quarters', unit: 'qtr', text: plural(combo.quarters, 'quarter') });
    if (combo.eighths) lines.push({ sku: 'eighths', unit: '8th', text: plural(combo.eighths, 'eighth') });
    if (combo.prerolls) lines.push({ sku: 'prerolls', unit: 'pre', text: plural(combo.prerolls, 'preroll') });
    return lines;
}

function ticketRows(lines) {
    return `<ul class="ticket__rows">${lines.map((line) => `
        <li class="ticket__row">
            <span class="ticket__item">
                ${line.sku ? `<span class="ticket__icon">${SKU_ICONS[line.sku]}</span>` : ''}
                <span>${line.text}</span>
            </span>
            ${line.unit ? `<span class="ticket__unit">${line.unit}</span>` : ''}
        </li>`).join('')}</ul>`;
}

function leftoverNote(leftover) {
    if (!(leftover > 0)) return '';
    return `<p class="ticket__leftover">${formatAmount(leftover)} g leftover</p>`;
}

function thcNote(breakdown) {
    if (!Number.isFinite(breakdown.perMg)) {
        return '<p class="ticket__note">Add label THC % for theoretical $/mg — not a dose.</p>';
    }
    return ticketRows([
        { text: `${formatAmount(breakdown.totalMg, 1)} mg on the label` },
        { text: `$${formatMoney(breakdown.perMg)} / mg (label math)` },
        { text: `$${formatMoney(breakdown.perTenMg)} / 10 mg` },
    ]);
}

function readCompareSide(prefix) {
    return {
        price: parseNumber(els[`${prefix}Price`].value),
        amount: parseNumber(els[`${prefix}Amount`].value),
        unit: els[`${prefix}Unit`].value || 'eighth',
        thcPercent: parseNumber(els[`${prefix}Thc`].value),
    };
}

function sideFilled(side) {
    return side.price !== null && side.amount !== null;
}

function renderCompare() {
    const left = readCompareSide('compareA');
    const right = readCompareSide('compareB');
    const rightStarted = right.price !== null || right.amount !== null || right.thcPercent !== null;

    if (!sideFilled(left)) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(left.price) || left.price < 0 || !Number.isFinite(left.amount) || left.amount <= 0) {
        return { error: 'Enter a price and weight for option A' };
    }
    const leftThc = validateThc(left.thcPercent);
    if (!leftThc.ok) return { error: leftThc.error };
    if (rightStarted && (!Number.isFinite(right.price) || right.price < 0 || !Number.isFinite(right.amount) || right.amount <= 0)) {
        return { error: 'Finish option B or leave it blank' };
    }
    const rightThc = validateThc(right.thcPercent);
    if (rightStarted && !rightThc.ok) return { error: rightThc.error };

    const leftGrams = toGrams(left.amount, left.unit);
    const rightInput = sideFilled(right)
        ? { price: right.price, grams: toGrams(right.amount, right.unit), thcPercent: rightThc.value }
        : null;
    const { a, b, winner } = compareDeals(
        { price: left.price, grams: leftGrams, thcPercent: leftThc.value },
        rightInput,
    );

    function dealCard(label, side, breakdown, isWin) {
        const win = isWin ? ' ticket--win' : '';
        const sticker = isWin ? '<span class="win-mark">Better buy</span>' : '';
        return `<article class="ticket${win}">
            ${sticker}
            <div class="ticket__title"><span>${label}</span><span>${formatAmount(side.amount)} ${UNITS[side.unit].short}</span></div>
            <div class="ticket__price">$${formatMoney(breakdown.perGram)}/g</div>
            <p class="ticket__note">$${formatMoney(breakdown.perOz)} / oz · $${formatMoney(breakdown.price)} total</p>
            ${thcNote(breakdown)}
        </article>`;
    }

    const headline = b
        ? (winner === 'tie'
            ? 'Same $/g'
            : `${winner === 'a' ? 'A' : 'B'} is the better buy`)
        : `$${formatMoney(a.perGram)} / G`;
    const sub = b
        ? (winner === 'tie'
            ? 'Price per gram matches'
            : `Lower $/g wins · A $${formatMoney(a.perGram)} · B $${formatMoney(b.perGram)}`)
        : `$${formatMoney(a.perOz)} / oz · ${formatAmount(leftGrams)} g`;

    const cards = b
        ? `${dealCard('Option A', left, a, winner === 'a')}${dealCard('Option B', right, b, winner === 'b')}`
        : dealCard('Option A', left, a, false);

    const handoffSide = winner === 'b' ? 'b' : 'a';
    const handoffDeal = handoffSide === 'b' ? right : left;
    lastHandoff = {
        lasts: handoffLastsFromDeal({ price: handoffDeal.price, amount: handoffDeal.amount, unit: handoffDeal.unit }),
    };

    showReceipt(`
        <div class="lcd__reading">${headline}</div>
        <div class="lcd__sub">${sub}</div>
        <div class="lcd__grid${b ? ' lcd__grid--deals' : ''}">${cards}</div>
        <button type="button" class="handoff" data-handoff="lasts">How long will this last?</button>`);

    return {
        mode: 'compare',
        inputs: {
            left: { price: left.price, amount: left.amount, unit: left.unit, thcPercent: leftThc.value },
            right: sideFilled(right)
                ? { price: right.price, amount: right.amount, unit: right.unit, thcPercent: rightThc.value }
                : null,
        },
        summary: b
            ? `A $${formatMoney(a.perGram)}/g vs B $${formatMoney(b.perGram)}/g`
            : `$${formatMoney(a.perGram)}/g`,
        result: a.perGram,
    };
}

function renderConvert() {
    const amount = parseNumber(els.convertAmount.value);
    if (amount === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0) {
        return { error: 'Enter a valid amount' };
    }

    const fromUnit = els.convertFrom.value || 'oz';
    const toUnit = els.convertTo.value || 'g';
    const { grams, units } = convertAll(amount, fromUnit);
    const toValue = units[toUnit];

    const rows = UNIT_ORDER.map((key) => `
        <li class="ticket__row">
            <span class="ticket__unit">${UNITS[key].short}</span>
            <span>${formatAmount(units[key])}</span>
        </li>`).join('');

    lastHandoff = {
        breakdown: { amount, unit: fromUnit },
    };

    showReceipt(`
        <div class="lcd__reading">${formatAmount(amount)} ${UNITS[fromUnit].short} = ${formatAmount(toValue)} ${UNITS[toUnit].short}</div>
        <div class="lcd__sub">${formatAmount(grams)} g base · 28 g ounce</div>
        <div class="lcd__grid">
            <div class="ticket">
                <div class="ticket__title"><span>All units</span></div>
                <ul class="ticket__rows">${rows}</ul>
            </div>
        </div>
        <button type="button" class="handoff" data-handoff="breakdown">Split this amount</button>`);

    return {
        mode: 'convert',
        inputs: { amount, fromUnit, toUnit },
        summary: `${formatAmount(amount)} ${fromUnit} → ${formatAmount(toValue)} ${toUnit}`,
        result: toValue,
    };
}

function renderBreakdown() {
    const amount = parseNumber(els.breakdownAmount.value);
    if (amount === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0) {
        return { error: 'Enter a valid amount' };
    }

    const grams = toGrams(amount, breakdownUnit);
    const max = maxUnits(grams, prerollGrams);
    const mixed = preferredCombinations(grams, {
        preferred: preferredBag,
        prerollGrams,
        maxResults: 6,
    });
    const unitShort = UNITS[breakdownUnit].short;
    const bagLabel = BAG_PREF_LABELS[preferredBag] || preferredBag;
    const primary = mixed[0];
    const leftoverLine = primary && primary.leftover > 0
        ? `<div class="lcd__sub">${formatAmount(primary.leftover)} g leftover after filling ${bagLabel}</div>`
        : '';

    const maxLines = comboLines(max);
    const individual = maxLines.length
        ? `<div class="ticket">
            <div class="ticket__title"><span>One size only</span></div>
            <p class="ticket__note">Each line is an alternative — pick one, not all.</p>
            ${ticketRows(maxLines)}
           </div>`
        : '';

    const mixedHtml = mixed.length
        ? `<div class="ticket">
            <div class="ticket__title"><span>Using ${bagLabel}</span></div>
            <p class="ticket__note">Fill this size first. Leftover splits into smaller bags and prerolls. Each mix is an alternative.</p>
            <div class="ticket__rows">
                ${mixed.map((combo) => `
                    <div class="ticket-combo">
                        ${ticketRows(comboLines(combo))}
                        ${leftoverNote(combo.leftover)}
                    </div>`).join('<hr class="ticket-divider">')}
            </div>
           </div>`
        : '';

    lastHandoff = {
        convert: { amount, fromUnit: breakdownUnit, toUnit: 'g' },
    };

    showReceipt(`
        <div class="lcd__reading">${formatAmount(amount)} ${unitShort} = ${formatAmount(grams)} G</div>
        ${leftoverLine}
        <div class="lcd__grid">${individual}${mixedHtml}</div>
        <button type="button" class="handoff" data-handoff="convert">See every unit</button>`);

    return {
        mode: 'breakdown',
        inputs: { amount, unit: breakdownUnit, prerollGrams, preferredBag },
        summary: `${formatAmount(amount)} ${breakdownUnit} → ${formatAmount(grams)} g`,
        result: grams,
    };
}

function renderLasts() {
    const amount = parseNumber(els.lastsAmount.value);
    const paid = parseNumber(els.lastsPaid.value);
    const daily = parseNumber(els.lastsDaily.value);

    if (amount === null || paid === null || daily === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(paid) || paid < 0 || !Number.isFinite(daily) || daily <= 0) {
        return { error: 'Enter amount, what you paid, and daily grams' };
    }

    const unit = els.lastsUnit.value || 'g';
    const grams = toGrams(amount, unit);
    const stats = stashStats({ grams, totalPaid: paid, dailyGrams: daily });

    lastHandoff = {
        compare: handoffCompareFromLasts({ totalPaid: paid, amount, unit }),
    };

    showReceipt(`
        <div class="lcd__reading">${formatAmount(stats.daysLeft, 1)} DAYS</div>
        <div class="lcd__sub">${formatAmount(grams)} g at ${formatAmount(daily)} g / day</div>
        <div class="lcd__grid">
            <div class="ticket">
                <div class="ticket__title"><span>What it cost</span></div>
                ${ticketRows([
                    { text: `$${formatMoney(stats.totalCost)} paid` },
                    { text: `$${formatMoney(stats.pricePerGram)} / g` },
                    { text: `$${formatMoney(stats.costPerOz)} / oz` },
                ])}
            </div>
        </div>
        <button type="button" class="handoff" data-handoff="compare">Compare this price</button>`);

    return {
        mode: 'lasts',
        inputs: {
            amount,
            unit,
            totalPaid: paid,
            dailyGrams: daily,
        },
        summary: `${formatAmount(stats.daysLeft, 1)} days`,
        result: stats.daysLeft,
    };
}

const RENDERERS = {
    compare: renderCompare,
    convert: renderConvert,
    breakdown: renderBreakdown,
    lasts: renderLasts,
};

function render({ save = false } = {}) {
    const payload = RENDERERS[mode]();
    if (!payload) return;
    if (payload.error) {
        if (save) showInvalid(payload.error);
        else els.result.classList.add('hidden');
        return;
    }
    if (save) {
        pushGTMEvent('calculator_used', { calculator_type: mode });
        saveToHistory(payload);
    }
}

function loadHistoryRecords() {
    try {
        return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch {
        return [];
    }
}

function saveToHistory(payload) {
    const history = loadHistoryRecords();
    history.unshift({
        ...payload,
        timestamp: new Date().toLocaleString(undefined, {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }),
    });
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 5)));
    } catch {
        showInvalid('Could not save on this device');
        return;
    }
    loadHistory();
}

function fillCompareSide(prefix, side) {
    if (!side) {
        els[`${prefix}Price`].value = '';
        els[`${prefix}Amount`].value = '';
        els[`${prefix}Thc`].value = '';
        return;
    }
    els[`${prefix}Price`].value = side.price ?? '';
    els[`${prefix}Amount`].value = side.amount ?? '';
    els[`${prefix}Unit`].value = UNITS[side.unit] ? side.unit : 'eighth';
    els[`${prefix}Thc`].value = side.thcPercent ?? '';
}

function restoreEntry(entry) {
    const mapped = migrateHistoryEntry(entry) || entry;
    const nextMode = resolveMode(mapped.mode) || 'breakdown';
    setMode(nextMode);

    const inputs = mapped.inputs || {};
    if (nextMode === 'breakdown') {
        els.breakdownAmount.value = inputs.amount ?? '';
        breakdownUnit = UNITS[inputs.unit] ? inputs.unit : 'oz';
        prerollGrams = PREROLL_SIZES.includes(Number(inputs.prerollGrams))
            ? Number(inputs.prerollGrams)
            : prerollGrams;
        preferredBag = BAG_PREFS.includes(inputs.preferredBag) ? inputs.preferredBag : preferredBag;
        setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
        els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].short;
        localStorage.setItem(BREAKDOWN_UNIT_KEY, breakdownUnit);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
        localStorage.setItem(BAG_PREF_KEY, preferredBag);
    } else if (nextMode === 'convert') {
        els.convertAmount.value = inputs.amount ?? '';
        els.convertFrom.value = inputs.fromUnit || 'oz';
        els.convertTo.value = inputs.toUnit || 'g';
    } else if (nextMode === 'compare') {
        fillCompareSide('compareA', inputs.left);
        fillCompareSide('compareB', inputs.right);
    } else if (nextMode === 'lasts') {
        els.lastsAmount.value = inputs.amount ?? '';
        els.lastsUnit.value = inputs.unit || 'g';
        els.lastsPaid.value = inputs.totalPaid ?? '';
        els.lastsDaily.value = inputs.dailyGrams ?? '';
    }

    render({ save: false });
}

function loadHistory() {
    const history = loadHistoryRecords();
    els.historyList.replaceChildren();
    els.clearHistory.hidden = history.length === 0;

    if (history.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'history__empty';
        empty.textContent = 'No saved results yet.';
        els.historyList.appendChild(empty);
        return;
    }

    history.forEach((raw) => {
        const entry = migrateHistoryEntry(raw) || raw;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'history-row';

        const amount = document.createElement('span');
        amount.className = 'history-row__amount';
        const label = entry.summary || 'Saved result';
        const modeName = MODE_LABELS[entry.mode] || entry.mode || '';
        amount.textContent = modeName ? `${modeName} · ${label}` : label;
        item.setAttribute('aria-label', `Restore ${amount.textContent}`);

        const time = document.createElement('span');
        time.className = 'history-row__time';
        time.textContent = entry.timestamp || '';

        item.append(amount, time);
        item.addEventListener('click', () => {
            pushGTMEvent('history_restore', { calculator_type: entry.mode || 'breakdown' });
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
            restoreEntry(entry);
        });
        els.historyList.appendChild(item);
    });
}

function applyHandoff(target) {
    const payload = lastHandoff && lastHandoff[target];
    if (!payload) return;
    setMode(target);
    if (target === 'lasts') {
        els.lastsAmount.value = payload.amount ?? '';
        els.lastsUnit.value = payload.unit || 'g';
        els.lastsPaid.value = payload.totalPaid ?? '';
        els.lastsDaily.focus();
    } else if (target === 'compare') {
        fillCompareSide('compareA', payload.left);
        fillCompareSide('compareB', payload.right);
    } else if (target === 'breakdown') {
        els.breakdownAmount.value = payload.amount ?? '';
        if (UNITS[payload.unit]) {
            breakdownUnit = payload.unit;
            setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
            els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].short;
        }
    } else if (target === 'convert') {
        els.convertAmount.value = payload.amount ?? '';
        els.convertFrom.value = payload.fromUnit || 'oz';
        els.convertTo.value = payload.toUnit || 'g';
    }
    render({ save: false });
}

function bindSegments() {
    els.breakdownUnitSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-unit]');
        if (!btn) return;
        breakdownUnit = btn.dataset.unit;
        localStorage.setItem(BREAKDOWN_UNIT_KEY, breakdownUnit);
        setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
        els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].short;
        debounceLive();
    });

    els.prerollSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-preroll]');
        if (!btn) return;
        prerollGrams = Number(btn.dataset.preroll);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        debounceLive();
    });

    els.bagPrefSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bag]');
        if (!btn) return;
        preferredBag = btn.dataset.bag;
        localStorage.setItem(BAG_PREF_KEY, preferredBag);
        setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
        debounceLive();
    });

    els.convertFlip.addEventListener('click', flipConvert);
    els.result.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-handoff]');
        if (!btn) return;
        applyHandoff(btn.dataset.handoff);
    });
    els.clearHistory.addEventListener('click', () => {
        localStorage.removeItem(HISTORY_KEY);
        loadHistory();
        pushGTMEvent('history_cleared', { calculator_type: mode });
    });
}

function flipConvert() {
    const fromUnit = els.convertFrom.value || 'oz';
    const toUnit = els.convertTo.value || 'g';
    els.convertFrom.value = toUnit;
    els.convertTo.value = fromUnit;
    debounceLive();
}

function bindModeTabs() {
    els.modeTabs.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-mode]');
        if (!tab) return;
        setMode(tab.dataset.mode);
    });

    els.modeTabs.addEventListener('keydown', (event) => {
        const tabs = [...els.modeTabs.querySelectorAll('[role="tab"]')];
        const index = tabs.findIndex((tab) => tab.dataset.mode === mode);
        if (index < 0) return;
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault();
        tabs[next].focus();
        setMode(tabs[next].dataset.mode);
    });
}

function scrollToAbout() {
    const about = document.getElementById('about');
    if (!about) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    about.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}

function applyHash() {
    const hash = location.hash.replace('#', '').toLowerCase();
    const resolved = resolveMode(hash);
    if (resolved) {
        setMode(resolved, { updateHash: false });
        return;
    }
    if (hash === 'about') scrollToAbout();
}

function cacheEls() {
    els.darkModeToggle = $('darkModeToggle');
    els.modeTabs = $('modeTabs');
    els.brandTag = $('brandTag');
    els.breakdownAmount = $('breakdownAmount');
    els.breakdownUnitLabel = $('breakdownUnitLabel');
    els.breakdownUnitSeg = $('breakdownUnitSeg');
    els.bagPrefSeg = $('bagPrefSeg');
    els.prerollSeg = $('prerollSeg');
    els.convertAmount = $('convertAmount');
    els.convertFrom = $('convertFrom');
    els.convertTo = $('convertTo');
    els.convertFlip = $('convertFlip');
    els.compareAPrice = $('compareAPrice');
    els.compareAAmount = $('compareAAmount');
    els.compareAUnit = $('compareAUnit');
    els.compareAThc = $('compareAThc');
    els.compareBPrice = $('compareBPrice');
    els.compareBAmount = $('compareBAmount');
    els.compareBUnit = $('compareBUnit');
    els.compareBThc = $('compareBThc');
    els.lastsAmount = $('lastsAmount');
    els.lastsUnit = $('lastsUnit');
    els.lastsPaid = $('lastsPaid');
    els.lastsDaily = $('lastsDaily');
    els.calcForm = $('calcForm');
    els.result = $('result');
    els.lcdContent = els.result.querySelector('.lcd__content');
    els.historyList = $('historyList');
    els.clearHistory = $('clearHistory');
}

function fillUnitSelects() {
    const options = UNIT_ORDER.map((key) =>
        `<option value="${key}">${UNITS[key].label}</option>`).join('');
    ['convertFrom', 'convertTo', 'compareAUnit', 'compareBUnit', 'lastsUnit'].forEach((id) => {
        els[id].innerHTML = options;
    });
    els.convertFrom.value = 'oz';
    els.convertTo.value = 'g';
    els.compareAUnit.value = 'eighth';
    els.compareBUnit.value = 'quarter';
    els.lastsUnit.value = 'g';
}

function bindLiveInputs() {
    const liveIds = [
        'breakdownAmount',
        'convertAmount',
        'convertFrom',
        'convertTo',
        'compareAPrice',
        'compareAAmount',
        'compareAUnit',
        'compareAThc',
        'compareBPrice',
        'compareBAmount',
        'compareBUnit',
        'compareBThc',
        'lastsAmount',
        'lastsUnit',
        'lastsPaid',
        'lastsDaily',
    ];
    liveIds.forEach((id) => {
        const node = $(id);
        node.addEventListener('input', debounceLive);
        node.addEventListener('change', debounceLive);
    });
}

function isHttp() {
    return location.protocol === 'http:' || location.protocol === 'https:';
}

function registerPwa() {
    if (!isHttp() || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').catch(function () {});
}

document.addEventListener('DOMContentLoaded', () => {
    cacheEls();
    fillUnitSelects();

    const savedUnit = localStorage.getItem(BREAKDOWN_UNIT_KEY);
    if (UNITS[savedUnit]) breakdownUnit = savedUnit;
    const savedPreroll = Number(localStorage.getItem(PREROLL_KEY));
    if (PREROLL_SIZES.includes(savedPreroll)) prerollGrams = savedPreroll;
    const savedBag = localStorage.getItem(BAG_PREF_KEY);
    if (BAG_PREFS.includes(savedBag)) preferredBag = savedBag;

    setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
    setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
    setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
    els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].short;

    initTheme();
    bindModeTabs();
    bindSegments();
    bindLiveInputs();
    loadHistory();
    const hash = location.hash.replace('#', '').toLowerCase();
    if (hash === 'about') {
        setMode('breakdown', { updateHash: false });
        scrollToAbout();
    } else {
        setMode(resolveMode(hash) || 'breakdown');
    }

    els.calcForm.addEventListener('submit', (event) => {
        event.preventDefault();
        render({ save: true });
    });

    window.addEventListener('hashchange', () => {
        applyHash();
    });

    registerPwa();
});
