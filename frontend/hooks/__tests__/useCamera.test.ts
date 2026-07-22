import { renderHook, act } from '@testing-library/react';
import { vi } from 'vitest';

import { useCamera } from '../useCamera';

// The hook only needs the detector-ready gate resolved and a format list; the
// real module probes window.BarcodeDetector and lazily imports the ponyfill.
vi.mock('../../lib/barcodeDetector', () => ({
    SCAN_FORMATS: ['ean_13', 'upc_a'],
    barcodeDetectorReady: Promise.resolve()
}));

interface FakeTrack {
    stop: ReturnType<typeof vi.fn>;
}

// A MediaStream stand-in exposing two spyable tracks.
function makeStream(): { tracks: FakeTrack[]; stream: MediaStream } {
    const tracks: FakeTrack[] = Array.from({ length: 2 }, () => ({ stop: vi.fn() }));
    return { tracks, stream: { getTracks: () => tracks } as unknown as MediaStream };
}

type FakeVideo = HTMLVideoElement & { play: ReturnType<typeof vi.fn> };

// A <video> element stand-in for videoRef; play() resolves unless overridden.
function makeVideo(play = vi.fn().mockResolvedValue(undefined)): FakeVideo {
    return { srcObject: null, play } as unknown as FakeVideo;
}

// A promise with externally-controlled settlement, for racing getUserMedia/play()
// against stopCamera/unmount.
function deferred<Value>() {
    let resolve!: (value: Value) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<Value>((promiseResolve, promiseReject) => {
        resolve = promiseResolve;
        reject = promiseReject;
    });
    return { promise, resolve, reject };
}

let getUserMedia: ReturnType<typeof vi.fn>;
let detectorCtor: ReturnType<typeof vi.fn>;
let originalMediaDevicesDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
    getUserMedia = vi.fn();
    detectorCtor = vi.fn();
    originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia },
        configurable: true
    });
    window.BarcodeDetector = detectorCtor as unknown as NonNullable<typeof window.BarcodeDetector>;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    delete window.BarcodeDetector;
    if (originalMediaDevicesDescriptor) {
        Object.defineProperty(navigator, 'mediaDevices', originalMediaDevicesDescriptor);
    } else {
        delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    }
    vi.restoreAllMocks();
});

// Starts the camera and flushes the srcObject/play() effect microtasks.
async function startCameraAndFlush(result: { current: ReturnType<typeof useCamera> }) {
    await act(async () => {
        await result.current.startCamera();
    });
    await act(async () => {});
}

describe('useCamera', () => {
    describe('getUserMedia failure messages', () => {
        it.each([
            ['NotAllowedError', 'Camera access denied'],
            ['NotFoundError', 'No camera found on this device'],
            ['NotReadableError', 'Camera is in use by another application']
        ])('maps %s to "%s"', async (errorName, expectedMessage) => {
            getUserMedia.mockRejectedValue(new DOMException('getUserMedia failed', errorName));

            const { result } = renderHook(() => useCamera());
            await startCameraAndFlush(result);

            expect(result.current.cameraError).toBe(expectedMessage);
            expect(result.current.cameraActive).toBe(false);
        });

        it('maps any other failure to the generic message', async () => {
            getUserMedia.mockRejectedValue(new Error('hardware exploded'));

            const { result } = renderHook(() => useCamera());
            await startCameraAndFlush(result);

            expect(result.current.cameraError).toBe('Camera failed to start');
            expect(result.current.cameraActive).toBe(false);
        });

        it('reports the HTTPS/localhost requirement when mediaDevices is unavailable', async () => {
            Object.defineProperty(navigator, 'mediaDevices', {
                value: undefined,
                configurable: true
            });

            const { result } = renderHook(() => useCamera());
            await startCameraAndFlush(result);

            expect(result.current.cameraError).toBe(
                'Camera unavailable in this browser context (HTTPS or localhost required)'
            );
        });

        it('clears a previous cameraError on the next start attempt', async () => {
            getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = makeVideo();
            await startCameraAndFlush(result);
            expect(result.current.cameraError).toBe('Camera access denied');

            getUserMedia.mockResolvedValue(makeStream().stream);
            await startCameraAndFlush(result);

            expect(result.current.cameraError).toBeNull();
            expect(result.current.cameraActive).toBe(true);
        });
    });

    describe('start / stop lifecycle', () => {
        it('activates the camera, attaches the stream, and builds the detector', async () => {
            const { stream } = makeStream();
            getUserMedia.mockResolvedValue(stream);
            const video = makeVideo();

            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = video;
            await startCameraAndFlush(result);

            expect(getUserMedia).toHaveBeenCalledWith({
                video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
            });
            expect(result.current.cameraActive).toBe(true);
            expect(result.current.streamRef.current).toBe(stream);
            expect(video.srcObject).toBe(stream);
            expect(video.play).toHaveBeenCalledTimes(1);
            expect(detectorCtor).toHaveBeenCalledWith({ formats: ['ean_13', 'upc_a'] });
        });

        it('ignores startCamera while a stream is already running', async () => {
            getUserMedia.mockResolvedValue(makeStream().stream);
            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = makeVideo();
            await startCameraAndFlush(result);

            await startCameraAndFlush(result);
            expect(getUserMedia).toHaveBeenCalledTimes(1);
        });

        it('stopCamera stops every track and clears the video srcObject', async () => {
            const { tracks, stream } = makeStream();
            getUserMedia.mockResolvedValue(stream);
            const video = makeVideo();

            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = video;
            await startCameraAndFlush(result);

            act(() => {
                result.current.stopCamera();
            });

            tracks.forEach(track => expect(track.stop).toHaveBeenCalledTimes(1));
            expect(video.srcObject).toBeNull();
            expect(result.current.streamRef.current).toBeNull();
            expect(result.current.cameraActive).toBe(false);
        });

        it('flags the browser unsupported when no BarcodeDetector lands on window', async () => {
            delete window.BarcodeDetector;

            const { result } = renderHook(() => useCamera());
            await act(async () => {});

            expect(result.current.supported).toBe(false);
        });

        it('marks unsupported when BarcodeDetector disappears before startCamera resumes', async () => {
            // Mount with the detector present so the mount effect keeps supported=true.
            const { result } = renderHook(() => useCamera());
            await act(async () => {});
            expect(result.current.supported).toBe(true);

            delete window.BarcodeDetector;
            await act(async () => {
                await result.current.startCamera();
            });

            // startCamera's own post-barcodeDetectorReady guard bails before getUserMedia.
            expect(result.current.supported).toBe(false);
            expect(getUserMedia).not.toHaveBeenCalled();

            // With supported now false, the next call exits immediately.
            await act(async () => {
                await result.current.startCamera();
            });
            expect(getUserMedia).not.toHaveBeenCalled();
        });
    });

    describe('startTokenRef race guard', () => {
        it('stops (not activates) a stream that resolves after stopCamera', async () => {
            const { tracks, stream } = makeStream();
            const pendingStream = deferred<MediaStream>();
            getUserMedia.mockReturnValue(pendingStream.promise);

            const { result } = renderHook(() => useCamera());
            let startPromise!: Promise<void>;
            act(() => {
                startPromise = result.current.startCamera();
            });
            // Let startCamera advance past barcodeDetectorReady to the getUserMedia await.
            await act(async () => {});

            act(() => {
                result.current.stopCamera();
            });

            await act(async () => {
                pendingStream.resolve(stream);
                await startPromise;
            });

            tracks.forEach(track => expect(track.stop).toHaveBeenCalledTimes(1));
            expect(result.current.cameraActive).toBe(false);
            expect(result.current.streamRef.current).toBeNull();
        });

        it('stops a stream that resolves after unmount', async () => {
            const { tracks, stream } = makeStream();
            const pendingStream = deferred<MediaStream>();
            getUserMedia.mockReturnValue(pendingStream.promise);

            const { result, unmount } = renderHook(() => useCamera());
            let startPromise!: Promise<void>;
            act(() => {
                startPromise = result.current.startCamera();
            });
            await act(async () => {});

            unmount(); // cleanup effect calls stopCamera, invalidating the token

            await act(async () => {
                pendingStream.resolve(stream);
                await startPromise;
            });

            tracks.forEach(track => expect(track.stop).toHaveBeenCalledTimes(1));
        });
    });

    describe('video.play() failure', () => {
        it('stops the camera and surfaces a playback error when play() rejects', async () => {
            const { tracks, stream } = makeStream();
            getUserMedia.mockResolvedValue(stream);
            const video = makeVideo(
                vi.fn().mockRejectedValue(new DOMException('autoplay blocked', 'NotAllowedError'))
            );

            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = video;
            await startCameraAndFlush(result);

            expect(result.current.cameraError).toBe(
                'Camera video playback failed — try starting the camera again'
            );
            expect(result.current.cameraActive).toBe(false);
            tracks.forEach(track => expect(track.stop).toHaveBeenCalledTimes(1));
            expect(video.srcObject).toBeNull();
        });

        it('ignores a play() rejection caused by stopCamera teardown (benign race)', async () => {
            const { stream } = makeStream();
            getUserMedia.mockResolvedValue(stream);
            const pendingPlay = deferred<void>();
            const video = makeVideo(vi.fn().mockReturnValue(pendingPlay.promise));

            const { result } = renderHook(() => useCamera());
            result.current.videoRef.current = video;
            await startCameraAndFlush(result);
            expect(video.play).toHaveBeenCalledTimes(1);

            // Teardown races the still-pending play(): the AbortError that follows
            // is expected noise and must not surface as a playback error.
            act(() => {
                result.current.stopCamera();
            });
            await act(async () => {
                pendingPlay.reject(new DOMException('interrupted by teardown', 'AbortError'));
            });

            expect(result.current.cameraError).toBeNull();
            expect(result.current.cameraActive).toBe(false);
        });
    });
});
