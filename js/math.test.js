const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    GRAMS_PER_LB,
    GRAMS_PER_OZ,
    combinations,
    convert,
    convertAll,
    formatAmount,
    greedyPack,
    leftoverGrams,
    maxUnits,
    pricePerGram,
    pricePerMg,
    skuTypes,
    stashStats,
    toGrams,
    totalThcMg,
    validateThc,
    valueBreakdown,
    compareDeals,
} = require('./math.js');

describe('retail conversions', () => {
    it('treats 1 oz as 28 g', () => {
        assert.equal(toGrams(1, 'oz'), 28);
        assert.equal(GRAMS_PER_OZ, 28);
    });

    it('treats 0.125 oz as 3.5 g (an eighth)', () => {
        assert.equal(toGrams(0.125, 'oz'), 3.5);
        assert.equal(toGrams(1, 'eighth'), 3.5);
    });

    it('converts 8 eighths back to 1 oz', () => {
        assert.equal(convert(8, 'eighth', 'oz'), 1);
    });

    it('uses a 448 g retail pound (16 × 28)', () => {
        assert.equal(GRAMS_PER_LB, 448);
        assert.equal(toGrams(1, 'lb'), 448);
        assert.equal(convert(16, 'oz', 'lb'), 1);
    });

    it('convertAll lists every retail unit from grams', () => {
        const { grams, units } = convertAll(1, 'oz');
        assert.equal(grams, 28);
        assert.equal(units.g, 28);
        assert.equal(units.eighth, 8);
        assert.equal(units.quarter, 4);
        assert.equal(units.half, 2);
        assert.equal(units.lb, 28 / 448);
    });
});

describe('portion packing', () => {
    it('reports max units for 1 oz', () => {
        assert.deepEqual(maxUnits(28, 1), {
            ounces: 1,
            halves: 2,
            quarters: 4,
            eighths: 8,
            prerolls: 28,
        });
    });

    it('keeps leftover grams instead of dropping under 1 g', () => {
        const pack = greedyPack(29.4, 1);
        assert.equal(pack.ounces, 1);
        assert.equal(pack.prerolls, 1);
        assert.equal(pack.leftover, 0.4);
        assert.equal(leftoverGrams(29.4, pack, 1), 0.4);
    });

    it('uses the configured preroll weight', () => {
        const pack = greedyPack(3, 0.5);
        assert.equal(pack.prerolls, 6);
        assert.equal(pack.leftover, 0);
    });

    it('returns mixed combinations ranked by fewest SKU types then leftover', () => {
        const mixed = combinations(28, { prerollGrams: 1, maxResults: 5 });
        assert.ok(mixed.length >= 1);
        assert.ok(mixed.every((combo) => skuTypes(combo) >= 2));
        for (let i = 1; i < mixed.length; i += 1) {
            const prev = skuTypes(mixed[i - 1]);
            const next = skuTypes(mixed[i]);
            assert.ok(prev <= next);
            if (prev === next) {
                assert.ok(mixed[i - 1].leftover <= mixed[i].leftover);
            }
        }
    });

    it('includes a two-type pack for 4.5 g', () => {
        const mixed = combinations(4.5, { prerollGrams: 1, maxResults: 5 });
        assert.ok(mixed.some((combo) => combo.eighths === 1 && combo.prerolls === 1));
    });

    it('caps results and stays cheap on large weights', () => {
        const mixed = combinations(280, { prerollGrams: 1, maxResults: 5 });
        assert.ok(mixed.length <= 5);
        assert.ok(mixed.every((combo) => skuTypes(combo) >= 2));
    });
});

describe('value and stash', () => {
    it('computes price per gram', () => {
        assert.equal(pricePerGram(35, 3.5), 10);
    });

    it('computes flower THC milligrams and $/mg', () => {
        assert.equal(totalThcMg(3.5, 22), 770);
        assert.equal(Number(pricePerMg(40, 3.5, 22).toFixed(6)), Number((40 / 770).toFixed(6)));
    });

    it('valueBreakdown adds per-10mg when THC % is present', () => {
        const result = valueBreakdown({ price: 40, grams: 3.5, thcPercent: 22 });
        assert.equal(result.perGram, 40 / 3.5);
        assert.equal(result.totalMg, 770);
        assert.ok(Math.abs(result.perTenMg - (40 / 770) * 10) < 1e-10);
    });

    it('stashStats returns cost, cost/oz, and days remaining', () => {
        const result = stashStats({ grams: 7, pricePerGram: 12, dailyGrams: 0.5 });
        assert.equal(result.totalCost, 84);
        assert.equal(result.costPerOz, 336);
        assert.equal(result.daysLeft, 14);
    });

    it('stashStats derives $/g from total paid', () => {
        const result = stashStats({ grams: 7, totalPaid: 84, dailyGrams: 0.5 });
        assert.equal(result.pricePerGram, 12);
        assert.equal(result.totalCost, 84);
        assert.equal(result.daysLeft, 14);
    });

    it('rejects THC above 100', () => {
        assert.equal(validateThc(150).ok, false);
        assert.equal(validateThc(-1).ok, false);
        assert.equal(validateThc(22).ok, true);
        assert.equal(validateThc(22).value, 22);
        assert.equal(validateThc(0).value, null);
        assert.equal(validateThc('').value, null);
    });

    it('compareDeals picks the lower $/g', () => {
        const result = compareDeals(
            { price: 40, grams: 3.5 },
            { price: 65, grams: 7 },
        );
        assert.equal(result.winner, 'b');
        assert.ok(result.b.perGram < result.a.perGram);
    });

    it('compareDeals ties equal $/g', () => {
        const result = compareDeals(
            { price: 40, grams: 3.5 },
            { price: 80, grams: 7 },
        );
        assert.equal(result.winner, 'tie');
    });

    it('compareDeals skips an empty second option', () => {
        const result = compareDeals({ price: 40, grams: 3.5 }, null);
        assert.equal(result.b, null);
        assert.equal(result.winner, null);
    });
});

describe('formatAmount', () => {
    it('drops trailing zeros on whole numbers', () => {
        assert.equal(formatAmount(28), '28');
        assert.equal(formatAmount(3.5), '3.5');
    });
});
