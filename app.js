const {
    DEFAULT_PREROLL_GRAMS,
    MODES,
    PREROLL_SIZES,
    UNITS,
    UNIT_ORDER,
    combinations,
    convertAll,
    formatAmount,
    formatMoney,
    greedyPack,
    maxUnits,
    stashStats,
    toGrams,
    valueBreakdown,
    pushGTMEvent,
} = window.BudMath;

const HISTORY_KEY = 'calculationHistory';
const PREROLL_KEY = 'prerollGrams';
const PORTION_UNIT_KEY = 'portionUnit';
const MODE_LABELS = {
    portion: 'Portion',
    convert: 'Convert',
    value: 'Value',
    stash: 'Stash',
};

const els = {};
let mode = 'portion';
let portionUnit = 'oz';
let prerollGrams = DEFAULT_PREROLL_GRAMS;
let liveTimer = 0;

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
    const resolved = MODES.includes(next) ? next : 'portion';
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

    els.brandTag.textContent = `Dispensary Scale · ${MODE_LABELS[resolved]}`;
    els.result.classList.add('hidden');
    if (els.lcdContent) render({ save: false });
}

function showLcd(html, { settle = true } = {}) {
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
        <div class="lcd__reading lcd__reading--error">INVALID</div>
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
    if (combo.ounces) lines.push({ icon: 'fa-scale-balanced', text: plural(combo.ounces, 'ounce') });
    if (combo.halves) lines.push({ icon: 'fa-scale-balanced', text: plural(combo.halves, 'half', 'halves') });
    if (combo.quarters) lines.push({ icon: 'fa-scale-balanced', text: plural(combo.quarters, 'quarter') });
    if (combo.eighths) lines.push({ icon: 'fa-weight-scale', text: plural(combo.eighths, 'eighth') });
    if (combo.prerolls) lines.push({ icon: 'fa-joint', text: plural(combo.prerolls, 'preroll') });
    return lines;
}

function ticketRows(lines) {
    return `<ul class="ticket__rows">${lines.map((line) => `
        <li class="ticket__row">
            <i class="fas ${line.icon}" aria-hidden="true"></i>
            <span>${line.text}</span>
        </li>`).join('')}</ul>`;
}

function leftoverNote(leftover) {
    if (!(leftover > 0)) return '';
    return `<p class="ticket__leftover">${formatAmount(leftover)} g leftover</p>`;
}

function renderPortion() {
    const amount = parseNumber(els.amountRemaining.value);
    if (amount === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0) {
        return { error: 'Enter a valid amount' };
    }

    const grams = toGrams(amount, portionUnit);
    const max = maxUnits(grams, prerollGrams);
    const greedy = greedyPack(grams, prerollGrams);
    const mixed = combinations(grams, { prerollGrams, maxResults: 5 });
    const unitShort = UNITS[portionUnit].short;
    const leftoverLine = greedy.leftover > 0
        ? `<div class="lcd__sub">${formatAmount(greedy.leftover)} G leftover</div>`
        : '';

    const maxLines = comboLines(max);
    const individual = maxLines.length
        ? `<div class="ticket">
            <div class="ticket__title"><i class="fas fa-cannabis" aria-hidden="true"></i><span>Individual options</span></div>
            ${ticketRows(maxLines)}
           </div>`
        : '';

    const mixedHtml = mixed.length
        ? `<div class="ticket">
            <div class="ticket__title"><i class="fas fa-shuffle" aria-hidden="true"></i><span>Mixed combinations</span></div>
            <div class="ticket__rows">
                ${mixed.map((combo) => `
                    <div class="ticket-combo">
                        ${ticketRows(comboLines(combo))}
                        ${leftoverNote(combo.leftover)}
                    </div>`).join('<hr class="ticket-divider">')}
            </div>
           </div>`
        : '';

    showLcd(`
        <div class="lcd__reading">${formatAmount(amount)} ${unitShort} = ${formatAmount(grams)} G</div>
        ${leftoverLine}
        <div class="lcd__grid">${individual}${mixedHtml}</div>`);

    return {
        mode: 'portion',
        inputs: { amount, unit: portionUnit, prerollGrams },
        summary: `${formatAmount(amount)} ${portionUnit} → ${formatAmount(grams)} g`,
        result: grams,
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

    showLcd(`
        <div class="lcd__reading">${formatAmount(amount)} ${UNITS[fromUnit].short} = ${formatAmount(toValue)} ${UNITS[toUnit].short}</div>
        <div class="lcd__sub">${formatAmount(grams)} G base</div>
        <div class="lcd__grid">
            <div class="ticket">
                <div class="ticket__title"><i class="fas fa-right-left" aria-hidden="true"></i><span>All units</span></div>
                <ul class="ticket__rows">${rows}</ul>
            </div>
        </div>`);

    return {
        mode: 'convert',
        inputs: { amount, fromUnit, toUnit },
        summary: `${formatAmount(amount)} ${fromUnit} → ${formatAmount(toValue)} ${toUnit}`,
        result: toValue,
    };
}

function renderValue() {
    const price = parseNumber(els.valuePrice.value);
    const amount = parseNumber(els.valueAmount.value);
    const thcRaw = els.valueThc.value;
    const thc = thcRaw === '' ? null : parseNumber(thcRaw);

    if (price === null || amount === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(amount) || amount <= 0) {
        return { error: 'Enter price and weight' };
    }
    if (thc !== null && (!Number.isFinite(thc) || thc < 0)) {
        return { error: 'Enter a valid THC %' };
    }

    const grams = toGrams(amount, els.valueUnit.value || 'g');
    const breakdown = valueBreakdown({
        price,
        grams,
        thcPercent: thc,
    });

    const thcBlock = Number.isFinite(breakdown.perMg)
        ? `<div class="ticket">
            <div class="ticket__title"><i class="fas fa-flask" aria-hidden="true"></i><span>THC value</span></div>
            ${ticketRows([
                { icon: 'fa-percent', text: `${formatAmount(breakdown.totalMg, 1)} mg total THC` },
                { icon: 'fa-tag', text: `$${formatMoney(breakdown.perMg)} / mg` },
                { icon: 'fa-tags', text: `$${formatMoney(breakdown.perTenMg)} / 10 mg` },
            ])}
           </div>`
        : '<p class="lcd__hint">Add THC % for $/mg</p>';

    showLcd(`
        <div class="lcd__reading">$${formatMoney(breakdown.perGram)} / G</div>
        <div class="lcd__sub">$${formatMoney(breakdown.perOz)} / OZ · ${formatAmount(grams)} G</div>
        <div class="lcd__grid">${thcBlock}</div>`);

    return {
        mode: 'value',
        inputs: {
            price,
            amount,
            unit: els.valueUnit.value || 'g',
            thcPercent: thc,
        },
        summary: `$${formatMoney(breakdown.perGram)}/g`,
        result: breakdown.perGram,
    };
}

function renderStash() {
    const amount = parseNumber(els.stashAmount.value);
    const ppg = parseNumber(els.stashPrice.value);
    const daily = parseNumber(els.stashDaily.value);

    if (amount === null || ppg === null || daily === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(ppg) || ppg < 0 || !Number.isFinite(daily) || daily <= 0) {
        return { error: 'Enter amount, $/g, and daily grams' };
    }

    const grams = toGrams(amount, els.stashUnit.value || 'g');
    const stats = stashStats({ grams, pricePerGram: ppg, dailyGrams: daily });

    showLcd(`
        <div class="lcd__reading">${formatAmount(stats.daysLeft, 1)} DAYS</div>
        <div class="lcd__sub">${formatAmount(grams)} G at ${formatAmount(daily)} G / day</div>
        <div class="lcd__grid">
            <div class="ticket">
                <div class="ticket__title"><i class="fas fa-wallet" aria-hidden="true"></i><span>Budget</span></div>
                ${ticketRows([
                    { icon: 'fa-dollar-sign', text: `$${formatMoney(stats.totalCost)} total` },
                    { icon: 'fa-scale-balanced', text: `$${formatMoney(stats.costPerOz)} / oz` },
                ])}
            </div>
        </div>`);

    return {
        mode: 'stash',
        inputs: {
            amount,
            unit: els.stashUnit.value || 'g',
            pricePerGram: ppg,
            dailyGrams: daily,
        },
        summary: `${formatAmount(stats.daysLeft, 1)} days`,
        result: stats.daysLeft,
    };
}

const RENDERERS = {
    portion: renderPortion,
    convert: renderConvert,
    value: renderValue,
    stash: renderStash,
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
        pushGTMEvent('calculation_success', {
            calculation_type: mode,
            input_amount: payload.inputs.amount ?? payload.inputs.price,
            result_amount: payload.result,
        });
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
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 5)));
    loadHistory();
}

function restoreEntry(entry) {
    const nextMode = MODES.includes(entry.mode) ? entry.mode : 'portion';
    setMode(nextMode);

    if (!entry.mode && entry.ounces != null) {
        els.amountRemaining.value = entry.ounces;
        portionUnit = 'oz';
        setSegment(els.portionUnitSeg, 'data-unit', 'oz');
        els.amountUnit.textContent = 'OZ';
        render({ save: false });
        return;
    }

    const inputs = entry.inputs || {};
    if (nextMode === 'portion') {
        els.amountRemaining.value = inputs.amount ?? '';
        portionUnit = UNITS[inputs.unit] ? inputs.unit : 'oz';
        prerollGrams = PREROLL_SIZES.includes(Number(inputs.prerollGrams))
            ? Number(inputs.prerollGrams)
            : prerollGrams;
        setSegment(els.portionUnitSeg, 'data-unit', portionUnit);
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        els.amountUnit.textContent = UNITS[portionUnit].short;
        localStorage.setItem(PORTION_UNIT_KEY, portionUnit);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
    } else if (nextMode === 'convert') {
        els.convertAmount.value = inputs.amount ?? '';
        els.convertFrom.value = inputs.fromUnit || 'oz';
        els.convertTo.value = inputs.toUnit || 'g';
    } else if (nextMode === 'value') {
        els.valuePrice.value = inputs.price ?? '';
        els.valueAmount.value = inputs.amount ?? '';
        els.valueUnit.value = inputs.unit || 'g';
        els.valueThc.value = inputs.thcPercent ?? '';
    } else if (nextMode === 'stash') {
        els.stashAmount.value = inputs.amount ?? '';
        els.stashUnit.value = inputs.unit || 'g';
        els.stashPrice.value = inputs.pricePerGram ?? '';
        els.stashDaily.value = inputs.dailyGrams ?? '';
    }

    render({ save: false });
}

function loadHistory() {
    const history = loadHistoryRecords();
    els.historyList.replaceChildren();

    if (history.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'history__empty';
        empty.textContent = 'No weigh-ins yet.';
        els.historyList.appendChild(empty);
        return;
    }

    history.forEach((entry) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'history-row';

        const amount = document.createElement('span');
        amount.className = 'history-row__amount';
        const label = entry.summary
            || (entry.ounces != null ? `${entry.ounces} oz → ${entry.grams} g` : 'Saved read');
        amount.textContent = entry.mode && entry.mode !== 'portion'
            ? `${MODE_LABELS[entry.mode] || entry.mode} · ${label}`
            : label;

        const time = document.createElement('span');
        time.className = 'history-row__time';
        time.textContent = entry.timestamp || '';

        item.append(amount, time);
        item.addEventListener('click', () => {
            pushGTMEvent('history_calculation_click', {
                calculation_value: entry.inputs?.amount ?? entry.ounces,
                calculator_type: entry.mode || 'portion',
            });
            window.scrollTo({ top: 0, behavior: 'smooth' });
            restoreEntry(entry);
        });
        els.historyList.appendChild(item);
    });
}

function bindSegments() {
    els.portionUnitSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-unit]');
        if (!btn) return;
        portionUnit = btn.dataset.unit;
        localStorage.setItem(PORTION_UNIT_KEY, portionUnit);
        setSegment(els.portionUnitSeg, 'data-unit', portionUnit);
        els.amountUnit.textContent = UNITS[portionUnit].short;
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

function modeFromHash() {
    const hash = location.hash.replace('#', '').toLowerCase();
    return MODES.includes(hash) ? hash : null;
}

function scrollToAbout() {
    const about = document.getElementById('about');
    if (about) about.scrollIntoView({ behavior: 'smooth' });
}

function applyHash() {
    const hash = location.hash.replace('#', '').toLowerCase();
    if (MODES.includes(hash)) {
        setMode(hash, { updateHash: false });
        return;
    }
    if (hash === 'about') scrollToAbout();
}

function cacheEls() {
    els.darkModeToggle = $('darkModeToggle');
    els.modeTabs = $('modeTabs');
    els.brandTag = $('brandTag');
    els.amountRemaining = $('amountRemaining');
    els.amountUnit = $('amountUnit');
    els.portionUnitSeg = $('portionUnitSeg');
    els.prerollSeg = $('prerollSeg');
    els.convertAmount = $('convertAmount');
    els.convertFrom = $('convertFrom');
    els.convertTo = $('convertTo');
    els.valuePrice = $('valuePrice');
    els.valueAmount = $('valueAmount');
    els.valueUnit = $('valueUnit');
    els.valueThc = $('valueThc');
    els.stashAmount = $('stashAmount');
    els.stashUnit = $('stashUnit');
    els.stashPrice = $('stashPrice');
    els.stashDaily = $('stashDaily');
    els.calcForm = $('calcForm');
    els.result = $('result');
    els.lcdContent = els.result.querySelector('.lcd__content');
    els.historyList = $('historyList');
}

function fillUnitSelects() {
    const options = UNIT_ORDER.map((key) =>
        `<option value="${key}">${UNITS[key].label}</option>`).join('');
    els.convertFrom.innerHTML = options;
    els.convertTo.innerHTML = options;
    els.convertFrom.value = 'oz';
    els.convertTo.value = 'g';

    const small = ['g', 'oz', 'eighth'].map((key) =>
        `<option value="${key}">${UNITS[key].label}</option>`).join('');
    els.valueUnit.innerHTML = small;
    els.stashUnit.innerHTML = small;
    els.valueUnit.value = 'g';
    els.stashUnit.value = 'g';
}

function bindLiveInputs() {
    const liveIds = [
        'amountRemaining',
        'convertAmount',
        'convertFrom',
        'convertTo',
        'valuePrice',
        'valueAmount',
        'valueUnit',
        'valueThc',
        'stashAmount',
        'stashUnit',
        'stashPrice',
        'stashDaily',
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
    if (!isHttp()) return;
    if (!document.querySelector('link[rel="manifest"]')) {
        const link = document.createElement('link');
        link.rel = 'manifest';
        link.href = 'manifest.json';
        document.head.appendChild(link);
    }
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').catch(function () {});
}

document.addEventListener('DOMContentLoaded', () => {
    cacheEls();
    fillUnitSelects();

    const savedUnit = localStorage.getItem(PORTION_UNIT_KEY);
    if (UNITS[savedUnit]) portionUnit = savedUnit;
    const savedPreroll = Number(localStorage.getItem(PREROLL_KEY));
    if (PREROLL_SIZES.includes(savedPreroll)) prerollGrams = savedPreroll;

    setSegment(els.portionUnitSeg, 'data-unit', portionUnit);
    setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
    els.amountUnit.textContent = UNITS[portionUnit].short;

    initTheme();
    bindModeTabs();
    bindSegments();
    bindLiveInputs();
    loadHistory();
    setMode(modeFromHash() || 'portion', { updateHash: false });
    if (!location.hash) history.replaceState(null, '', '#portion');
    if (location.hash.replace('#', '') === 'about') scrollToAbout();

    els.calcForm.addEventListener('submit', (event) => {
        event.preventDefault();
        pushGTMEvent('calculator_used', { calculator_type: mode });
        render({ save: true });
    });

    window.addEventListener('hashchange', () => {
        applyHash();
    });

    registerPwa();
});
