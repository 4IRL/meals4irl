import { useState, useRef, useEffect, useCallback } from 'react';
import type { RefObject } from 'react';

const SCAN_INTERVAL_MS = 300;
const FLASH_MS = 400;

/** Structural subset of BarcodeDetector that the scan loop needs (keeps tests mock-friendly). */
export interface ScanDetector {
    detect(source: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]>;
}

export interface ScannedBarcode {
    value: string;
    format: string;
}

interface UseScanLoopArgs {
    cameraActive: boolean;
    detectorRef: RefObject<ScanDetector | null>;
    videoRef: RefObject<HTMLVideoElement | null>;
    stopCamera?: () => void;
}

/**
 * Polls the live video frame for barcodes every 300ms while the camera is active.
 *
 * Ported from barcode-scanner's src/hooks/useScanLoop.js. On a hit it records the
 * first barcode, flashes, stops the camera, and halts the loop. `lastDetectedRef`
 * dedupes the same code across camera restarts until `clearDetected()` is called
 * ("Scan another"), after which the same code re-triggers.
 */
export const useScanLoop = ({ cameraActive, detectorRef, videoRef, stopCamera }: UseScanLoopArgs) => {
    const [detected, setDetected] = useState<ScannedBarcode | null>(null);
    const [flash, setFlash] = useState<boolean>(false);

    const scanLoopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastDetectedRef = useRef<string | null>(null);

    useEffect(() => {
        if (!cameraActive || !detectorRef.current || !videoRef.current) return;

        // Guards against a zombie loop: an in-flight detect() resolving after this
        // effect's cleanup must neither set state nor reschedule.
        let cancelled = false;

        const scan = async () => {
            try {
                const video = videoRef.current;
                const detector = detectorRef.current;
                // readyState >= 2 (HAVE_CURRENT_DATA): a frame is available to detect on.
                if (video && detector && video.readyState >= 2) {
                    const barcodes = await detector.detect(video);
                    if (cancelled) return;
                    if (barcodes.length > 0) {
                        const barcode = barcodes[0];
                        if (barcode.rawValue !== lastDetectedRef.current) {
                            lastDetectedRef.current = barcode.rawValue;
                            setDetected({ value: barcode.rawValue, format: barcode.format });
                            setFlash(true);
                            flashTimeoutRef.current = setTimeout(() => setFlash(false), FLASH_MS);
                            stopCamera?.();
                            return; // hit: halt the loop (camera is stopping)
                        }
                    }
                }
            } catch (err) {
                if (import.meta.env.DEV) {
                    console.warn('[useScanLoop] detect failed:', err);
                }
            }
            if (cancelled) return;
            scanLoopRef.current = setTimeout(scan, SCAN_INTERVAL_MS);
        };

        scanLoopRef.current = setTimeout(scan, SCAN_INTERVAL_MS);
        return () => {
            cancelled = true;
            if (scanLoopRef.current) clearTimeout(scanLoopRef.current);
        };
    }, [cameraActive, detectorRef, videoRef, stopCamera]);

    // Unmount-only: clear the pending flash reset. Deliberately NOT part of the scan
    // effect's cleanup — a hit stops the camera, which re-runs that cleanup while the
    // flash timeout must survive to flip `flash` back off.
    useEffect(
        () => () => {
            if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
        },
        []
    );

    const clearDetected = useCallback(() => {
        setDetected(null);
        lastDetectedRef.current = null;
    }, []);

    return { detected, clearDetected, flash };
};
