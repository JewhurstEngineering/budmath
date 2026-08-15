window.dataLayer = window.dataLayer || [];
window.BudMath = window.BudMath || {};

window.BudMath.pushGTMEvent = function pushGTMEvent(eventName, eventData) {
    window.dataLayer.push(Object.assign({ event: eventName }, eventData || {}));
};
