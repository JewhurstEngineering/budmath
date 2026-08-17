(function (root, factory) {
    const math = (typeof module === 'object' && module.exports)
        ? require('./math.js')
        : root.BudMath;
    const api = factory(math);
    if (typeof module === 'object' && module.exports) {
        module.exports = Object.assign({}, math, api);
    }
    root.BudMath = Object.assign(root.BudMath || {}, api);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (math) {
    const { resolveMode, toGrams } = math;

    function migrateHistoryEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        const mapped = Object.assign({}, entry);
        if (!mapped.mode && mapped.ounces != null) {
            mapped.mode = 'breakdown';
            mapped.inputs = {
                amount: mapped.ounces,
                unit: 'oz',
                prerollGrams: mapped.prerollGrams,
            };
        }
        mapped.mode = resolveMode(mapped.mode) || mapped.mode;
        const inputs = mapped.inputs ? Object.assign({}, mapped.inputs) : {};

        if (mapped.mode === 'compare' && inputs.price != null && !inputs.left) {
            mapped.inputs = {
                left: {
                    price: inputs.price,
                    amount: inputs.amount,
                    unit: inputs.unit || 'g',
                    thcPercent: inputs.thcPercent,
                },
                right: null,
            };
        } else if (mapped.mode === 'lasts' && inputs.totalPaid == null && inputs.pricePerGram != null) {
            const grams = inputs.amount != null
                ? toGrams(inputs.amount, inputs.unit || 'g')
                : Number(inputs.grams);
            mapped.inputs = Object.assign({}, inputs, {
                totalPaid: Number.isFinite(grams) ? grams * Number(inputs.pricePerGram) : inputs.pricePerGram,
            });
        } else {
            mapped.inputs = inputs;
        }
        return mapped;
    }

    function dealFromCompareSide(side) {
        if (!side) return null;
        return {
            price: side.price,
            amount: side.amount,
            unit: side.unit || 'g',
        };
    }

    function handoffLastsFromDeal(deal) {
        if (!deal) return null;
        return {
            amount: deal.amount,
            unit: deal.unit || 'g',
            totalPaid: deal.price,
        };
    }

    function handoffCompareFromLasts(inputs) {
        if (!inputs) return null;
        return {
            left: {
                price: inputs.totalPaid,
                amount: inputs.amount,
                unit: inputs.unit || 'g',
                thcPercent: null,
            },
            right: null,
        };
    }

    return {
        migrateHistoryEntry,
        dealFromCompareSide,
        handoffLastsFromDeal,
        handoffCompareFromLasts,
    };
}));
