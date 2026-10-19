import '@testing-library/jest-dom';

// jsdom does not implement scrollIntoView (ScanModal scrolls its save error
// into view); a no-op lets tests spy on it. Node-environment test files have
// no Element at all.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
}
