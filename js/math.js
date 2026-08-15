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

    function valueBreakdown(input) {
        const price = input.price;
        const grams = input.grams;
        const thcPercent = input.thcPercent;
        const perGram = pricePerGram(price, grams);
        const result = {
            grams: Number(grams),
            price: Number(price),
            perGram,
            perOz: Number.isFinite(perGram) ? perGram * GRAMS_PER_OZ : NaN,
        };
        if (thcPercent !== undefined && thcPercent !== null && thcPercent !== '') {
            const percent = Number(thcPercent);
            if (Number.isFinite(percent) && percent > 0) {
                result.thcPercent = percent;
                result.totalMg = totalThcMg(grams, percent);
                result.perMg = pricePerMg(price, grams, percent);
                result.perTenMg = Number.isFinite(result.perMg) ? result.perMg * 10 : NaN;
            }
        }
        return result;
    }

    function stashStats(input) {
        const g = Number(input.grams);
        const rate = Number(input.pricePerGram);
        const daily = Number(input.dailyGrams);
        return {
            grams: g,
            totalCost: Number.isFinite(g) && Number.isFinite(rate) ? g * rate : NaN,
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
        greedyPack,
        pricePerGram,
        totalThcMg,
        pricePerMg,
        valueBreakdown,
        stashStats,
    };
}));
