import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The module under test resolves its detector choice in a top-level promise,
// so each test resets the module registry, mocks the ponyfill import, shapes
// window.BarcodeDetector, and then imports the module fresh.

class FakePonyfillDetector {
    static getSupportedFormats = vi.fn();
}

const ALL_FORMATS = [
    'qr_code',
    'ean_13',
    'ean_8',
    'code_128',
    'code_39',
    'upc_a',
    'upc_e',
    'data_matrix',
    'pdf417',
    'aztec'
];

const makeNative = (supportedFormats: string[] | (() => Promise<string[]>)) =>
    class FakeNativeDetector {
        static getSupportedFormats =
            typeof supportedFormats === 'function'
                ? vi.fn(supportedFormats)
                : vi.fn().mockResolvedValue(supportedFormats);
    };

const ponyfillLoaded = vi.fn();

const importFresh = async () => {
    vi.doMock('barcode-detector/ponyfill', () => {
        ponyfillLoaded();
        return { BarcodeDetector: FakePonyfillDetector };
    });
    const module = await import('@/lib/barcodeDetector');
    await module.barcodeDetectorReady;
    return module;
};

describe('barcodeDetectorReady detector selection', () => {
    beforeEach(() => {
        vi.resetModules();
        ponyfillLoaded.mockClear();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        delete window.BarcodeDetector;
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.doUnmock('barcode-detector/ponyfill');
        delete window.BarcodeDetector;
    });

    it('scans for the full source-app format set including upc_a and qr_code', async () => {
        const { SCAN_FORMATS } = await importFresh();
        expect([...SCAN_FORMATS].sort()).toEqual([...ALL_FORMATS].sort());
    });

    it('installs the ponyfill when no native detector exists', async () => {
        await importFresh();
        expect(ponyfillLoaded).toHaveBeenCalled();
        expect(window.BarcodeDetector).toBe(FakePonyfillDetector);
    });

    it('keeps a native detector that supports every scan format', async () => {
        const Native = makeNative(ALL_FORMATS);
        window.BarcodeDetector = Native as unknown as typeof window.BarcodeDetector;
        await importFresh();
        expect(ponyfillLoaded).not.toHaveBeenCalled();
        expect(window.BarcodeDetector).toBe(Native);
    });

    it('replaces a native detector reporting zero formats (desktop Chrome)', async () => {
        window.BarcodeDetector = makeNative([]) as unknown as typeof window.BarcodeDetector;
        await importFresh();
        expect(ponyfillLoaded).toHaveBeenCalled();
        expect(window.BarcodeDetector).toBe(FakePonyfillDetector);
    });

    it('replaces a native detector missing any required format (macOS lacks upc_a)', async () => {
        const partial = ALL_FORMATS.filter(format => format !== 'upc_a');
        window.BarcodeDetector = makeNative(partial) as unknown as typeof window.BarcodeDetector;
        await importFresh();
        expect(ponyfillLoaded).toHaveBeenCalled();
        expect(window.BarcodeDetector).toBe(FakePonyfillDetector);
    });

    it('replaces a native detector whose getSupportedFormats rejects', async () => {
        window.BarcodeDetector = makeNative(() =>
            Promise.reject(new Error('boom'))
        ) as unknown as typeof window.BarcodeDetector;
        await importFresh();
        expect(ponyfillLoaded).toHaveBeenCalled();
        expect(window.BarcodeDetector).toBe(FakePonyfillDetector);
    });
});
