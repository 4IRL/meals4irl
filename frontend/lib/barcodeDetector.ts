import type { BarcodeDetector as BarcodeDetectorPonyfill, BarcodeFormat } from 'barcode-detector/ponyfill';

// Full format set from the source app (barcode-scanner useCamera.js) — retail
// product codes (UPC-A dominates household groceries) plus the 2D formats.
export const SCAN_FORMATS: readonly BarcodeFormat[] = [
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

declare global {
    interface Window {
        BarcodeDetector?: typeof BarcodeDetectorPonyfill;
    }
}

// A native BarcodeDetector is only trusted if it can decode every format we
// scan for. Desktop Chrome (Windows/Linux) exposes the API but supports zero
// formats — detect() silently never fires — and macOS omits upc_a; both must
// fall through to the ponyfill despite the API being present.
const nativeSupportsAllFormats = async (): Promise<boolean> => {
    const native = window.BarcodeDetector;
    if (!native?.getSupportedFormats) return false;
    try {
        const supported = await native.getSupportedFormats();
        return SCAN_FORMATS.every(format => supported.includes(format));
    } catch (err) {
        if (import.meta.env.DEV) console.warn('[barcodeDetector] getSupportedFormats() failed:', err);
        return false;
    }
};

const installPonyfill = (): Promise<void> =>
    import('barcode-detector/ponyfill')
        .then(module => {
            window.BarcodeDetector = module.BarcodeDetector;
        })
        .catch(err => {
            if (import.meta.env.DEV) {
                console.warn('[barcodeDetector] ponyfill load failed:', err);
            }
        });

// Resolves once a usable BarcodeDetector implementation is on window. The
// zxing-wasm ponyfill chunk is only fetched where native support is missing
// or incomplete; a fully-capable native detector (Android Chrome) skips it.
export const barcodeDetectorReady: Promise<void> =
    typeof window === 'undefined'
        ? Promise.resolve()
        : nativeSupportsAllFormats().then(nativeOk => {
              if (nativeOk) return;
              if (import.meta.env.DEV && window.BarcodeDetector) {
                  console.warn(
                      '[barcodeDetector] native BarcodeDetector lacks required formats; using ponyfill'
                  );
              }
              return installPonyfill();
          });
