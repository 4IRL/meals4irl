import { useState, useRef, useEffect, useCallback } from 'react';
import type { BarcodeDetector } from 'barcode-detector/ponyfill';

import { SCAN_FORMATS, barcodeDetectorReady } from '../lib/barcodeDetector';

/**
 * Owns the rear-camera stream lifecycle and the BarcodeDetector instance.
 *
 * Ported from barcode-scanner's src/hooks/useCamera.js. Instead of raising a
 * toast, camera-denied and unsupported-browser conditions are surfaced as
 * returned state (`cameraError`, `supported`) for the Pantry panel to render.
 */
export const useCamera = () => {
    const [cameraActive, setCameraActive] = useState<boolean>(false);
    const [supported, setSupported] = useState<boolean>(true);
    const [cameraError, setCameraError] = useState<string | null>(null);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const detectorRef = useRef<BarcodeDetector | null>(null);
    // Incremented on every startCamera/stopCamera; invalidates pending getUserMedia awaits.
    const startTokenRef = useRef(0);

    useEffect(() => {
        let disposed = false;
        void barcodeDetectorReady.then(() => {
            if (!disposed && !('BarcodeDetector' in window)) setSupported(false);
        });
        return () => {
            disposed = true;
        };
    }, []);

    const stopCamera = useCallback(() => {
        startTokenRef.current += 1; // invalidate any pending startCamera
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) videoRef.current.srcObject = null;
        setCameraActive(false);
    }, []);

    // Release the camera when the consuming component unmounts while active.
    useEffect(() => () => stopCamera(), [stopCamera]);

    // After setCameraActive(true), the <video> element mounts and videoRef becomes
    // non-null. Only then can we safely assign srcObject and call play().
    useEffect(() => {
        if (!cameraActive || !streamRef.current || !videoRef.current) return;
        const token = startTokenRef.current;
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch((err: unknown) => {
            // stopCamera/unmount tore the stream down mid-play(): the resulting
            // AbortError is expected teardown noise, not a playback failure.
            if (token !== startTokenRef.current) return;
            if (import.meta.env.DEV) {
                console.warn('[useCamera] video play() failed:', err);
            }
            // Playback never started (autoplay policy NotAllowedError,
            // NotSupportedError, AbortError): stop the camera so the UI falls
            // back to the "Camera is off" view instead of claiming to scan.
            stopCamera();
            setCameraError('Camera video playback failed — try starting the camera again');
        });
    }, [cameraActive, stopCamera]);

    const startCamera = useCallback(async () => {
        if (!supported) return;
        if (streamRef.current) return; // camera already running
        if (!navigator.mediaDevices?.getUserMedia) {
            setCameraError('Camera unavailable in this browser context (HTTPS or localhost required)');
            return;
        }
        setCameraError(null);
        const token = ++startTokenRef.current;

        await barcodeDetectorReady;
        if (!window.BarcodeDetector) {
            setSupported(false);
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
            });
            if (token !== startTokenRef.current) {
                // stopCamera/unmount raced the permission prompt: discard the stream.
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            streamRef.current = stream;

            detectorRef.current = new window.BarcodeDetector({
                formats: [...SCAN_FORMATS]
            });

            setCameraActive(true); // triggers the useEffect above once <video> mounts
        } catch (err) {
            if (import.meta.env.DEV) {
                console.warn('[useCamera] camera access failed:', err);
            }
            const name = err instanceof DOMException ? err.name : '';
            switch (name) {
                case 'NotAllowedError':
                    setCameraError('Camera access denied');
                    break;
                case 'NotFoundError':
                    setCameraError('No camera found on this device');
                    break;
                case 'NotReadableError':
                    setCameraError('Camera is in use by another application');
                    break;
                default:
                    setCameraError('Camera failed to start');
            }
        }
    }, [supported]);

    return {
        cameraActive,
        setCameraActive,
        supported,
        cameraError,
        videoRef,
        streamRef,
        detectorRef,
        startCamera,
        stopCamera
    };
};
