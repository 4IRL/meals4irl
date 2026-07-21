import type { BarcodeDetector as BarcodeDetectorPonyfill, BarcodeFormat } from 'barcode-detector/ponyfill';

// Grocery-relevant subset of detector formats. The scan flow only needs retail
// product codes — QR/data-matrix/etc. from the source app are intentionally dropped.
export const SCAN_FORMATS: readonly BarcodeFormat[] = [
    'ean_13',
    'ean_8',
    'upc_a',
    'upc_e',
    'code_128'
];

declare global {
    interface Window {
        BarcodeDetector?: typeof BarcodeDetectorPonyfill;
    }
}

// Resolves once a BarcodeDetector implementation is available on window. The
// zxing-wasm ponyfill chunk is only fetched where the native detector is
// missing (Firefox/Safari); Chromium never downloads it.
export const barcodeDetectorReady: Promise<void> =
    typeof window === 'undefined' || 'BarcodeDetector' in window
        ? Promise.resolve()
        : import('barcode-detector/ponyfill')
              .then(module => {
                  window.BarcodeDetector = module.BarcodeDetector;
              })
              .catch(err => {
                  if (import.meta.env.DEV) {
                      console.warn('[barcodeDetector] ponyfill load failed:', err);
                  }
              });
