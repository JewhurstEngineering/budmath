(function (root, factory) {
    const units = (typeof module === 'object' && module.exports)
        ? require('./units.js')
        : root.BudMathUnits;
    const api = factory(units);
    const merged = Object.assign({}, units, api);
    if (typeof module === 'object' && module.exports) {
        module.exports = merged;
    }
    root.BudMath = Object.assign(root.BudMath || {}, merged);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (units) {
    const {
        DEFAULT_PREROLL_GRAMS,
        GRAMS_PER_EIGHTH,
        GRAMS_PER_HALF,
        GRAMS_PER_OZ,
        GRAMS_PER_QUARTER,
        UNITS,
        UNIT_ORDER,
    } = units;

    const FULL_SEARCH_GRAMS = 56;
    const SKU_KEYS = ['ounces', 'halves', 'quarters', 'eighths', 'prerolls'];
    const BAG_STEPS = [
        { key: 'ounces', grams: GRAMS_PER_OZ },
        { key: 'halves', grams: GRAMS_PER_HALF },
        { key: 'quarters', grams: GRAMS_PER_QUARTER },
        { key: 'eighths', grams: GRAMS_PER_EIGHTH },
    ];

    function roundGrams(n) {
        return Math.round((n + Number.EPSILON) * 100) / 100;
    }

    function formatAmount(n, digits = 4) {
        if (!Number.isFinite(n)) return '—';
        const rounded = Number(n.toFixed(digits));
        if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
            return String(Math.round(rounded));
        }
        return String(rounded);
    }

    function formatMoney(n) {
        if (!Number.isFinite(n)) return '—';
        return n.toFixed(2);
    }

    function toGrams(amount, unit) {
        const spec = UNITS[unit];
        if (!spec) {
            throw new Error(`Unknown unit: ${unit}`);
        }
        return roundGrams(Number(amount) * spec.grams);
    }

    function fromGrams(grams, unit) {
        const spec = UNITS[unit];
        if (!spec) {
            throw new Error(`Unknown unit: ${unit}`);
        }
        return Number(grams) / spec.grams;
    }

    function convert(amount, fromUnit, toUnit) {
        return fromGrams(toGrams(amount, fromUnit), toUnit);
    }

    function convertAll(amount, fromUnit) {
        const grams = toGrams(amount, fromUnit);
        const converted = {};
        for (const key of UNIT_ORDER) {
            converted[key] = fromGrams(grams, key);
        }
        return { grams, units: converted };
    }

    function maxUnits(grams, prerollGrams = DEFAULT_PREROLL_GRAMS) {
        const g = Number(grams);
        const roll = Number(prerollGrams) || DEFAULT_PREROLL_GRAMS;
        return {
            ounces: Math.floor(g / GRAMS_PER_OZ),
            halves: Math.floor(g / GRAMS_PER_HALF),
            quarters: Math.floor(g / GRAMS_PER_QUARTER),
            eighths: Math.floor(g / GRAMS_PER_EIGHTH),
            prerolls: Math.floor((g + 1e-9) / roll),
        };
    }

    function comboWeight(combo, prerollGrams = DEFAULT_PREROLL_GRAMS) {
        return roundGrams(
            (combo.ounces || 0) * GRAMS_PER_OZ
            + (combo.halves || 0) * GRAMS_PER_HALF
            + (combo.quarters || 0) * GRAMS_PER_QUARTER
            + (combo.eighths || 0) * GRAMS_PER_EIGHTH
            + (combo.prerolls || 0) * prerollGrams,
        );
    }

    function leftoverGrams(totalGrams, combo, prerollGrams = DEFAULT_PREROLL_GRAMS) {
        return roundGrams(Number(totalGrams) - comboWeight(combo, prerollGrams));
    }

    function skuTypes(combo) {
        return SKU_KEYS.filter((key) => (combo[key] || 0) > 0).length;
    }

    function packageCount(combo) {
        return SKU_KEYS.reduce((sum, key) => sum + (combo[key] || 0), 0);
    }

    function withLeftover(combo, totalGrams, prerollGrams) {
        return {
            ounces: combo.ounces || 0,
            halves: combo.halves || 0,
            quarters: combo.quarters || 0,
            eighths: combo.eighths || 0,
            prerolls: combo.prerolls || 0,
            leftover: leftoverGrams(totalGrams, combo, prerollGrams),
        };
    }

    function fillRemainder(base, remaining, prerollGrams) {
        const roll = Number(prerollGrams) || DEFAULT_PREROLL_GRAMS;
        const rem = roundGrams(Math.max(remaining, 0));
        const prerolls = Math.floor((rem + 1e-9) / roll);
        return {
            ounces: base.ounces || 0,
            halves: base.halves || 0,
            quarters: base.quarters || 0,
            eighths: base.eighths || 0,
            prerolls,
        };
    }

    function greedyFrom(grams, startIndex, prerollGrams) {
        const steps = [
            ['ounces', GRAMS_PER_OZ],
            ['halves', GRAMS_PER_HALF],
            ['quarters', GRAMS_PER_QUARTER],
            ['eighths', GRAMS_PER_EIGHTH],
        ];
        const combo = { ounces: 0, halves: 0, quarters: 0, eighths: 0, prerolls: 0 };
        let rem = grams;
        for (let i = startIndex; i < steps.length; i += 1) {
            const key = steps[i][0];
            const weight = steps[i][1];
            combo[key] = Math.floor((rem + 1e-9) / weight);
            rem = roundGrams(rem - combo[key] * weight);
        }
        return fillRemainder(combo, rem, prerollGrams);
    }

    function comboKey(combo) {
        return SKU_KEYS.map((key) => combo[key] || 0).join('-');
    }

    function searchMixed(totalGrams, prerollGrams) {
        const found = [];
        const maxOz = Math.floor(totalGrams / GRAMS_PER_OZ);
        for (let ounces = 0; ounces <= maxOz; ounces += 1) {
            const afterOz = roundGrams(totalGrams - ounces * GRAMS_PER_OZ);
            const maxHalf = Math.floor(afterOz / GRAMS_PER_HALF);
            for (let halves = 0; halves <= maxHalf; halves += 1) {
                const afterHalf = roundGrams(afterOz - halves * GRAMS_PER_HALF);
                const maxQuarter = Math.floor(afterHalf / GRAMS_PER_QUARTER);
                for (let quarters = 0; quarters <= maxQuarter; quarters += 1) {
                    const afterQuarter = roundGrams(afterHalf - quarters * GRAMS_PER_QUARTER);
                    const maxEighth = Math.floor(afterQuarter / GRAMS_PER_EIGHTH);
                    for (let eighths = 0; eighths <= maxEighth; eighths += 1) {
                        const afterEighth = roundGrams(afterQuarter - eighths * GRAMS_PER_EIGHTH);
                        const combo = fillRemainder(
                            { ounces, halves, quarters, eighths },
                            afterEighth,
                            prerollGrams,
                        );
                        found.push(withLeftover(combo, totalGrams, prerollGrams));
                    }
                }
            }
        }
        return found;
    }

    function strategicPacks(totalGrams, prerollGrams) {
        const packs = [];
        for (let start = 0; start < 4; start += 1) {
            packs.push(greedyFrom(totalGrams, start, prerollGrams));
        }
        const greedy = greedyFrom(totalGrams, 0, prerollGrams);
        if (greedy.ounces > 0) {
            const rest = roundGrams(totalGrams - (greedy.ounces - 1) * GRAMS_PER_OZ);
            const smaller = greedyFrom(rest, 1, prerollGrams);
            packs.push(Object.assign({}, smaller, { ounces: greedy.ounces - 1 }));
        }
        if (greedy.ounces > 1) {
            const halfOz = Math.floor(greedy.ounces / 2);
            const rest = roundGrams(totalGrams - halfOz * GRAMS_PER_OZ);
            const smaller = greedyFrom(rest, 1, prerollGrams);
            packs.push(Object.assign({}, smaller, { ounces: halfOz }));
        }
        return packs.map((combo) => withLeftover(combo, totalGrams, prerollGrams));
    }

    function combinations(totalGrams, options) {
        const prerollGrams = (options && options.prerollGrams) || DEFAULT_PREROLL_GRAMS;
        const maxResults = (options && options.maxResults) || 5;
        const grams = Number(totalGrams);
        if (!Number.isFinite(grams) || grams < 0) {
            return [];
        }

        const raw = grams <= FULL_SEARCH_GRAMS
            ? searchMixed(grams, prerollGrams)
            : strategicPacks(grams, prerollGrams);

        const unique = new Map();
        for (const combo of raw) {
            if (skuTypes(combo) < 2) continue;
            const key = comboKey(combo);
            if (!unique.has(key)) {
                unique.set(key, combo);
            }
        }

        return Array.from(unique.values())
            .sort((a, b) => {
                const typeDiff = skuTypes(a) - skuTypes(b);
                if (typeDiff !== 0) return typeDiff;
                if (a.leftover !== b.leftover) return a.leftover - b.leftover;
                return packageCount(a) - packageCount(b);
            })
            .slice(0, maxResults);
    }

    function greedyPack(totalGrams, prerollGrams) {
        const roll = prerollGrams == null ? DEFAULT_PREROLL_GRAMS : prerollGrams;
        return withLeftover(greedyFrom(Number(totalGrams), 0, roll), totalGrams, roll);
    }

    function emptyCombo() {
        return { ounces: 0, halves: 0, quarters: 0, eighths: 0, prerolls: 0 };
    }

    function packRemainderVariants(remaining, startIndex, prerollGrams) {
        const variants = [];
        const smaller = BAG_STEPS.slice(startIndex);
        function rec(i, rem, acc) {
            if (i >= smaller.length) {
                variants.push(fillRemainder(acc, rem, prerollGrams));
                return;
            }
            const step = smaller[i];
            const maxN = Math.floor((rem + 1e-9) / step.grams);
            for (let n = maxN; n >= 0; n -= 1) {
                const next = Object.assign(emptyCombo(), acc);
                next[step.key] = n;
                rec(i + 1, roundGrams(rem - n * step.grams), next);
            }
        }
        rec(0, remaining, emptyCombo());
        if (variants.length <= 8) return variants;
        return variants
            .map((combo) => ({ combo, left: leftoverGrams(remaining, combo, prerollGrams) }))
            .sort((a, b) => a.left - b.left || packageCount(a.combo) - packageCount(b.combo))
            .slice(0, 8)
            .map((row) => row.combo);
    }

    function copyCombo(combo) {
        const next = emptyCombo();
        SKU_KEYS.forEach((key) => {
            next[key] = combo[key] || 0;
        });
        return next;
    }

    function promotePreferred(count, prefIndex) {
        const seen = new Map();
        function add(combo) {
            const key = comboKey(combo);
            if (!seen.has(key)) seen.set(key, combo);
        }

        const start = emptyCombo();
        start[BAG_STEPS[prefIndex].key] = count;
        add(start);

        let combo = start;
        for (let i = prefIndex; i > 0; i -= 1) {
            const here = BAG_STEPS[i];
            const larger = BAG_STEPS[i - 1];
            const ratio = Math.round(larger.grams / here.grams);
            const have = combo[here.key] || 0;
            const convert = Math.floor(have / ratio);
            if (convert <= 0) break;

            if (have - ratio > 0) {
                const one = copyCombo(combo);
                one[here.key] = have - ratio;
                one[larger.key] = (one[larger.key] || 0) + 1;
                add(one);
            }

            const all = copyCombo(combo);
            all[here.key] = have - convert * ratio;
            all[larger.key] = (all[larger.key] || 0) + convert;
            add(all);
            combo = all;
        }
        return Array.from(seen.values());
    }

    function preferredCombinations(totalGrams, options) {
        const prerollGrams = (options && options.prerollGrams) || DEFAULT_PREROLL_GRAMS;
        const maxResults = (options && options.maxResults) || 6;
        const preferred = (options && options.preferred) || 'eighths';
        const grams = Number(totalGrams);
        if (!Number.isFinite(grams) || grams < 0) return [];

        const found = BAG_STEPS.findIndex((step) => step.key === preferred);
        const prefIndex = found < 0 ? 3 : found;
        const step = BAG_STEPS[prefIndex];
        const preferredCount = Math.floor((grams + 1e-9) / step.grams);
        const rem = roundGrams(grams - preferredCount * step.grams);
        const remainderVariants = packRemainderVariants(rem, prefIndex + 1, prerollGrams);
        const bases = promotePreferred(preferredCount, prefIndex);

        const unique = new Map();
        function add(combo) {
            const full = withLeftover(combo, grams, prerollGrams);
            if (packageCount(full) <= 0) return;
            const key = comboKey(full);
            if (!unique.has(key)) unique.set(key, full);
        }

        for (const base of bases) {
            for (const rest of remainderVariants) {
                add({
                    ounces: (base.ounces || 0) + (rest.ounces || 0),
                    halves: (base.halves || 0) + (rest.halves || 0),
                    quarters: (base.quarters || 0) + (rest.quarters || 0),
                    eighths: (base.eighths || 0) + (rest.eighths || 0),
                    prerolls: rest.prerolls || 0,
                });
            }
        }

        const primary = withLeftover(greedyFrom(grams, prefIndex, prerollGrams), grams, prerollGrams);
        const primaryKey = comboKey(primary);
        if (packageCount(primary) > 0 && !unique.has(primaryKey)) {
            unique.set(primaryKey, primary);
        }
        const rest = Array.from(unique.values())
            .filter((combo) => comboKey(combo) !== primaryKey)
            .sort((a, b) => {
                const prefDiff = (b[step.key] || 0) - (a[step.key] || 0);
                if (prefDiff) return prefDiff;
                if (a.leftover !== b.leftover) return a.leftover - b.leftover;
                const typeDiff = skuTypes(a) - skuTypes(b);
                if (typeDiff) return typeDiff;
                return packageCount(a) - packageCount(b);
            });

        if (packageCount(primary) <= 0) return rest.slice(0, maxResults);
        return [primary].concat(rest).slice(0, maxResults);
    }

    function pricePerGram(price, grams) {
        const g = Number(grams);
        if (!Number.isFinite(g) || g <= 0) return NaN;
        return Number(price) / g;
    }

    function totalThcMg(grams, thcPercent) {
        return Number(grams) * 1000 * (Number(thcPercent) / 100);
    }

    function pricePerMg(price, grams, thcPercent) {
        const mg = totalThcMg(grams, thcPercent);
        if (!Number.isFinite(mg) || mg <= 0) return NaN;
        return Number(price) / mg;
    }

    function validateThc(thc) {
        if (thc === null || thc === undefined || thc === '') {
            return { ok: true, value: null };
        }
        const n = Number(thc);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
            return { ok: false, error: 'THC % must be 0–100' };
        }
        return { ok: true, value: n > 0 ? n : null };
    }

    function valueBreakdown(input) {
        const price = input.price;
        const grams = input.grams;
        const thcCheck = validateThc(input.thcPercent);
        const thcPercent = thcCheck.ok ? thcCheck.value : null;
        const perGram = pricePerGram(price, grams);
        const result = {
            grams: Number(grams),
            price: Number(price),
            perGram,
            perOz: Number.isFinite(perGram) ? perGram * GRAMS_PER_OZ : NaN,
        };
        if (thcPercent !== null) {
            result.thcPercent = thcPercent;
            result.totalMg = totalThcMg(grams, thcPercent);
            result.perMg = pricePerMg(price, grams, thcPercent);
            result.perTenMg = Number.isFinite(result.perMg) ? result.perMg * 10 : NaN;
        }
        return result;
    }

    function isFilledDeal(input) {
        if (!input) return false;
        const price = Number(input.price);
        const grams = Number(input.grams);
        return Number.isFinite(price) && price >= 0 && Number.isFinite(grams) && grams > 0;
    }

    function compareDeals(left, right) {
        const a = valueBreakdown(left);
        const b = isFilledDeal(right) ? valueBreakdown(right) : null;
        let winner = null;
        if (b && Number.isFinite(a.perGram) && Number.isFinite(b.perGram)) {
            if (a.perGram < b.perGram - 1e-9) winner = 'a';
            else if (b.perGram < a.perGram - 1e-9) winner = 'b';
            else winner = 'tie';
        }
        return { a, b, winner };
    }

    function stashStats(input) {
        const g = Number(input.grams);
        const daily = Number(input.dailyGrams);
        let rate = Number(input.pricePerGram);
        let totalCost = Number(input.totalPaid);
        if (!Number.isFinite(totalCost) && Number.isFinite(g) && Number.isFinite(rate)) {
            totalCost = g * rate;
        }
        if (!Number.isFinite(rate) && Number.isFinite(totalCost) && g > 0) {
            rate = totalCost / g;
        }
        return {
            grams: g,
            totalCost,
            pricePerGram: rate,
            costPerOz: Number.isFinite(rate) ? rate * GRAMS_PER_OZ : NaN,
            daysLeft: Number.isFinite(g) && Number.isFinite(daily) && daily > 0 ? g / daily : NaN,
        };
    }

    return {
        roundGrams,
        formatAmount,
        formatMoney,
        toGrams,
        fromGrams,
        convert,
        convertAll,
        maxUnits,
        comboWeight,
        leftoverGrams,
        skuTypes,
        packageCount,
        combinations,
        preferredCombinations,
        greedyPack,
        pricePerGram,
        totalThcMg,
        pricePerMg,
        validateThc,
        valueBreakdown,
        isFilledDeal,
        compareDeals,
        stashStats,
    };
}));

