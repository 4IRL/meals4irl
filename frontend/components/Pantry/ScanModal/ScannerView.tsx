import { RefObject } from 'react';
import { Camera, CameraOff, TriangleAlert } from 'lucide-react';

type ScannerViewProps = {
    supported: boolean;
    cameraActive: boolean;
    cameraError: string | null;
    videoRef: RefObject<HTMLVideoElement | null>;
    onStart: () => void;
    onStop: () => void;
};

// Camera feed + scanline/bracket overlay + start/stop controls. Structure ported
// from barcode-scanner's ScannerView/CameraView/DetectionPanel, recreated with
// Tailwind (no barcode-scanner CSS).
const ScannerView = ({
    supported,
    cameraActive,
    cameraError,
    videoRef,
    onStart,
    onStop
}: ScannerViewProps) => {
    if (!supported) {
        return (
            <div className="bg-gray-800 rounded-lg p-6 text-center text-gray-300 border border-gray-700">
                <TriangleAlert size={32} className="mx-auto mb-3 text-amber-500" />
                <p className="font-medium mb-1">Barcode scanning is not supported in this browser.</p>
                <p className="text-sm text-gray-400">
                    For best results, use Chrome on Android or Chrome/Edge on desktop.
                </p>
            </div>
        );
    }

    return (
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="relative aspect-video bg-black rounded-lg overflow-hidden">
                {cameraActive ? (
                    <>
                        {/* useCamera assigns srcObject once this element mounts */}
                        <video
                            ref={videoRef}
                            playsInline
                            muted
                            autoPlay
                            className="w-full h-full object-cover"
                        />
                        {/* Bracket frame + scanline overlay */}
                        <div
                            className="absolute inset-0 flex items-center justify-center pointer-events-none"
                            aria-hidden="true"
                        >
                            <div className="w-4/5 h-1/2 rounded-lg border-2 border-indigo-400/90" />
                        </div>
                        <div
                            className="absolute left-[10%] right-[10%] top-1/2 h-px bg-red-500/90 animate-pulse pointer-events-none"
                            aria-hidden="true"
                        />
                        <p className="absolute bottom-2 inset-x-0 text-center text-sm text-gray-200">
                            Align the barcode inside the frame
                        </p>
                    </>
                ) : (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 p-4">
                        <CameraOff size={40} className="mb-3" />
                        <p className="mb-4 text-center">
                            Camera is off.
                            <br />
                            Start it to begin scanning.
                        </p>
                        <button
                            className="min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                            onClick={onStart}
                        >
                            <Camera size={18} className="mr-2" />
                            Start Camera
                        </button>
                    </div>
                )}
            </div>

            {/* Detection status row */}
            <div className="flex items-center mt-3 text-sm text-gray-300">
                <span
                    className={`w-2.5 h-2.5 rounded-full mr-2 ${
                        cameraActive ? 'bg-green-500 animate-pulse' : 'bg-gray-600'
                    }`}
                    aria-hidden="true"
                />
                <span>{cameraActive ? 'Scanning — detection is automatic' : 'Camera off'}</span>
                {cameraActive && (
                    <button
                        className="ml-auto min-h-12 min-w-12 px-3 py-1 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors"
                        onClick={onStop}
                    >
                        Stop
                    </button>
                )}
            </div>

            {cameraError && !cameraActive && (
                <p className="mt-2 text-sm text-red-500">{cameraError}</p>
            )}
        </div>
    );
};

export default ScannerView;
