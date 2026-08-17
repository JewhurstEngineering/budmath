const {
    DEFAULT_PREROLL_GRAMS,
    MODES,
    PREROLL_SIZES,
    UNITS,
    UNIT_ORDER,
    combinations,
    compareDeals,
    convertAll,
    formatAmount,
    formatMoney,
    greedyPack,
    handoffCompareFromLasts,
    handoffLastsFromDeal,
    maxUnits,
    migrateHistoryEntry,
    resolveMode,
    stashStats,
    toGrams,
    validateThc,
    pushGTMEvent,
} = window.BudMath;

const HISTORY_KEY = 'calculationHistory';
const PREROLL_KEY = 'prerollGrams';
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

function comboLines(combo) {
    const lines = [];
    if (combo.ounces) lines.push({ unit: 'oz', text: plural(combo.ounces, 'ounce') });
    if (combo.halves) lines.push({ unit: 'half', text: plural(combo.halves, 'half', 'halves') });
    if (combo.quarters) lines.push({ unit: 'qtr', text: plural(combo.quarters, 'quarter') });
    if (combo.eighths) lines.push({ unit: '8th', text: plural(combo.eighths, 'eighth') });
    if (combo.prerolls) lines.push({ unit: 'pre', text: plural(combo.prerolls, 'preroll') });
    return lines;
}

function ticketRows(lines) {
    return `<ul class="ticket__rows">${lines.map((line) => `
        <li class="ticket__row">
            <span>${line.text}</span>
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
    const greedy = greedyPack(grams, prerollGrams);
    const mixed = combinations(grams, { prerollGrams, maxResults: 5 });
    const unitShort = UNITS[breakdownUnit].short;
    const leftoverLine = greedy.leftover > 0
        ? `<div class="lcd__sub">${formatAmount(greedy.leftover)} g leftover if you take the largest bags first</div>`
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
            <div class="ticket__title"><span>Mix of sizes</span></div>
            <p class="ticket__note">Fewest bag types first, then least leftover.</p>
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
        inputs: { amount, unit: breakdownUnit, prerollGrams },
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
        setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].short;
        localStorage.setItem(BREAKDOWN_UNIT_KEY, breakdownUnit);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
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

    setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
    setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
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
