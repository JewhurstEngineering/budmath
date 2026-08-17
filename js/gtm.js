window.dataLayer = window.dataLayer || [];
window.BudMath = window.BudMath || {};

window.BudMath.pushGTMEvent = function pushGTMEvent(eventName, eventData) {
    const safe = eventData ? Object.assign({}, eventData) : {};
    delete safe.input_amount;
    delete safe.result_amount;
    delete safe.calculation_value;
    window.dataLayer.push(Object.assign({ event: eventName }, safe));
};
