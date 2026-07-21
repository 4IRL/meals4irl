import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';
import { useScanLoop } from '../useScanLoop';
import type { ScanDetector } from '../useScanLoop';

// A detect() result the mock detector returns for a given code.
const hit = (rawValue: string, format = 'ean_13') => [{ rawValue, format }];

interface Harness {
    detect: ReturnType<typeof vi.fn>;
    detectorRef: { current: ScanDetector | null };
    videoRef: { current: HTMLVideoElement | null };
    stopCamera: ReturnType<typeof vi.fn>;
}

// Builds mocked refs for the hook. `readyState: 4` (HAVE_ENOUGH_DATA) passes the
// frame-availability gate; tests override it to exercise the gate itself.
function makeHarness(readyState = 4): Harness {
    const detect = vi.fn().mockResolvedValue([]);
    return {
        detect,
        detectorRef: { current: { detect } as unknown as ScanDetector },
        videoRef: { current: { readyState } as unknown as HTMLVideoElement },
        stopCamera: vi.fn()
    };
}

function renderScanLoop(harness: Harness, cameraActive = true) {
    return renderHook(
        ({ active }: { active: boolean }) =>
            useScanLoop({
                cameraActive: active,
                detectorRef: harness.detectorRef,
                videoRef: harness.videoRef,
                stopCamera: harness.stopCamera
            }),
        { initialProps: { active: cameraActive } }
    );
}

// Advances fake timers through one 300ms poll tick, flushing the async detect().
async function tick(ms = 300) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('useScanLoop', () => {
    it('reports the first detected barcode, flashes, and stops the camera', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        const { result } = renderScanLoop(harness);
        expect(result.current.detected).toBeNull();

        await tick();

        expect(result.current.detected).toEqual({ value: '036200002506', format: 'ean_13' });
        expect(result.current.flash).toBe(true);
        expect(harness.stopCamera).toHaveBeenCalledTimes(1);

        // Flash clears after 400ms.
        await tick(400);
        expect(result.current.flash).toBe(false);
    });

    it('halts the poll loop after a hit', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        renderScanLoop(harness);
        await tick();
        expect(harness.detect).toHaveBeenCalledTimes(1);

        // No further polls are scheduled once a barcode lands.
        await tick(1500);
        expect(harness.detect).toHaveBeenCalledTimes(1);
    });

    it('picks the first barcode when several are in frame', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue([
            { rawValue: '111111111111', format: 'upc_a' },
            { rawValue: '222222222222', format: 'upc_a' }
        ]);

        const { result } = renderScanLoop(harness);
        await tick();

        expect(result.current.detected).toEqual({ value: '111111111111', format: 'upc_a' });
    });

    it('dedupes the same code across a camera restart', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        const { result, rerender } = renderScanLoop(harness);
        await tick();
        expect(harness.stopCamera).toHaveBeenCalledTimes(1);

        // Restart the camera without clearing: the same code must not re-fire.
        rerender({ active: false });
        rerender({ active: true });
        await tick(900);

        expect(harness.detect.mock.calls.length).toBeGreaterThan(1); // loop kept polling
        expect(harness.stopCamera).toHaveBeenCalledTimes(1); // but never re-hit
        expect(result.current.detected).toEqual({ value: '036200002506', format: 'ean_13' });
    });

    it('clearDetected resets state and lets the same code re-trigger', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        const { result, rerender } = renderScanLoop(harness);
        await tick();
        expect(result.current.detected).not.toBeNull();

        act(() => {
            result.current.clearDetected();
        });
        expect(result.current.detected).toBeNull();

        // "Scan another": restart the camera; the identical code fires again.
        rerender({ active: false });
        rerender({ active: true });
        await tick();

        expect(result.current.detected).toEqual({ value: '036200002506', format: 'ean_13' });
        expect(harness.stopCamera).toHaveBeenCalledTimes(2);
    });

    it('detects a different code after the first without clearing', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        const { result, rerender } = renderScanLoop(harness);
        await tick();

        harness.detect.mockResolvedValue(hit('070470496542', 'upc_a'));
        rerender({ active: false });
        rerender({ active: true });
        await tick();

        expect(result.current.detected).toEqual({ value: '070470496542', format: 'upc_a' });
        expect(harness.stopCamera).toHaveBeenCalledTimes(2);
    });

    it('does not call detect until the video has a frame (readyState gate)', async () => {
        const harness = makeHarness(0); // HAVE_NOTHING

        renderScanLoop(harness);
        await tick(900);
        expect(harness.detect).not.toHaveBeenCalled();

        // Once frames arrive, the still-running loop starts detecting.
        (harness.videoRef.current as unknown as { readyState: number }).readyState = 4;
        await tick(300);
        expect(harness.detect).toHaveBeenCalled();
    });

    it('does not start the loop while the camera is inactive', async () => {
        const harness = makeHarness();
        harness.detect.mockResolvedValue(hit('036200002506'));

        const { result } = renderScanLoop(harness, false);
        await tick(900);

        expect(harness.detect).not.toHaveBeenCalled();
        expect(result.current.detected).toBeNull();
    });

    it('keeps polling after a detect error and warns instead of throwing', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const harness = makeHarness();
        harness.detect
            .mockRejectedValueOnce(new Error('detector busy'))
            .mockResolvedValue(hit('036200002506'));

        const { result } = renderScanLoop(harness);
        await tick(); // first tick: rejection swallowed, loop reschedules
        expect(result.current.detected).toBeNull();

        await tick(); // second tick: detection succeeds
        expect(result.current.detected).toEqual({ value: '036200002506', format: 'ean_13' });
        expect(warnSpy).toHaveBeenCalled();
    });

    it('stops scheduling polls on unmount', async () => {
        const harness = makeHarness();

        const { unmount } = renderScanLoop(harness);
        await tick();
        const callsBeforeUnmount = harness.detect.mock.calls.length;

        unmount();
        await tick(1500);
        expect(harness.detect.mock.calls.length).toBe(callsBeforeUnmount);
    });
});
