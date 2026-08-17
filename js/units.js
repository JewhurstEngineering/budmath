/** US retail cannabis weights. Menus round an ounce to 28 g, not 28.35. */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.BudMathUnits = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const GRAMS_PER_OZ = 28;
    const GRAMS_PER_HALF = 14;
    const GRAMS_PER_QUARTER = 7;
    const GRAMS_PER_EIGHTH = 3.5;
    const GRAMS_PER_LB = GRAMS_PER_OZ * 16;
    const DEFAULT_PREROLL_GRAMS = 1;
    const PREROLL_SIZES = [0.5, 0.75, 1];
    const BAG_PREFS = ['eighths', 'quarters', 'halves', 'ounces'];
    const DEFAULT_BAG_PREF = 'eighths';
    const BAG_PREF_LABELS = {
        eighths: 'eighths',
        quarters: 'quarters',
        halves: 'halves',
        ounces: 'ounces',
    };

    const UNITS = {
        g: { grams: 1, label: 'g', short: 'G' },
        oz: { grams: GRAMS_PER_OZ, label: 'oz', short: 'OZ' },
        eighth: { grams: GRAMS_PER_EIGHTH, label: 'eighth', short: '8TH' },
        quarter: { grams: GRAMS_PER_QUARTER, label: 'quarter', short: 'QTR' },
        half: { grams: GRAMS_PER_HALF, label: 'half', short: 'HALF' },
        lb: { grams: GRAMS_PER_LB, label: 'lb', short: 'LB' },
    };

    const UNIT_ORDER = ['g', 'oz', 'eighth', 'quarter', 'half', 'lb'];
    const MODES = ['breakdown', 'convert', 'compare', 'lasts'];
    const MODE_ALIASES = {
        portion: 'breakdown',
        value: 'compare',
        stash: 'lasts',
    };

    function resolveMode(raw) {
        const key = String(raw || '').replace(/^#/, '').toLowerCase();
        if (MODES.includes(key)) return key;
        if (MODE_ALIASES[key]) return MODE_ALIASES[key];
        return null;
    }

    return {
        GRAMS_PER_OZ,
        GRAMS_PER_HALF,
        GRAMS_PER_QUARTER,
        GRAMS_PER_EIGHTH,
        GRAMS_PER_LB,
        DEFAULT_PREROLL_GRAMS,
        PREROLL_SIZES,
        BAG_PREFS,
        DEFAULT_BAG_PREF,
        BAG_PREF_LABELS,
        UNITS,
        UNIT_ORDER,
        MODES,
        MODE_ALIASES,
        resolveMode,
    };
}));
