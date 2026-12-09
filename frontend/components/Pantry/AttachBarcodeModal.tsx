import { useEffect, useId, useRef, useState } from 'react';
import { ScanLine, X } from 'lucide-react';

import ScannerView from './ScanModal/ScannerView';
import BarcodeResult from './ScanModal/BarcodeResult';
import { useCamera } from '@/hooks/useCamera';
import { useScanLoop } from '@/hooks/useScanLoop';
import { productsAPI } from '@/api/productsAPI';
import { APIError } from '@/api/baseAPI';
import { Product } from '@/types/MealPlanTypes';

type AttachBarcodeModalProps = {
    product: Product;
    onClose: () => void;
    refreshPantry: () => void;
};

// Full-screen scanner that attaches a scanned barcode to a barcode-less Product.
// Mount it conditionally: unmounting releases the camera (useCamera's cleanup).
const AttachBarcodeModal = ({ product, onClose, refreshPantry }: AttachBarcodeModalProps) => {
    const { cameraActive, supported, cameraError, videoRef, detectorRef, startCamera, stopCamera } = useCamera();
    const { detected, clearDetected } = useScanLoop({ cameraActive, detectorRef, videoRef, stopCamera });
    const titleId = useId();

    const [saving, setSaving] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    // A blank code must never be sent: the backend stores a blank barcode as null.
    const code = detected?.value.trim() ?? '';

    const mountedRef = useRef(true);
    const openerRef = useRef<HTMLElement | null>(
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    );

    // The opening click is the user gesture the camera needs.
    useEffect(() => {
        void startCamera();
    }, [startCamera]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    // Return focus to the row button that opened the modal, if it still exists.
    useEffect(() => {
        const opener = openerRef.current;
        return () => {
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    useEffect(() => {
        if (saving) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [saving, onClose]);

    const attach = async () => {
        if (saving || !detected || !code) return;
        setError(null);
        setSaving(true);
        try {
            await productsAPI.updateProduct(product.id, { barcode: code, format: detected.format });
        } catch (err) {
            if (err instanceof APIError && err.status === 409) {
                // Another Product owns this barcode: report it, never overwrite or merge.
                console.warn('Attach barcode conflict:', err);
                let owner: Product | null = null;
                try {
                    owner = await productsAPI.getProductByBarcode(code);
                } catch (lookupErr) {
                    console.error('Barcode owner lookup error:', lookupErr);
                }
                if (!mountedRef.current) return;
                setError(
                    owner
                        ? `Barcode ${code} already belongs to ${owner.name}${owner.brand ? ` (${owner.brand})` : ''}. This product was not changed.`
                        : `${err.message} This product was not changed.`
                );
            } else {
                console.error('Attach barcode error:', err);
                if (mountedRef.current) {
                    setError(`Could not attach barcode: ${err instanceof Error ? err.message : String(err)}`);
                }
            }
            return;
        } finally {
            if (mountedRef.current) setSaving(false);
        }
        refreshPantry();
        onClose();
    };

    const scanAgain = () => {
        setError(null);
        clearDetected();
        void startCamera();
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="fixed inset-0 z-30 bg-gray-900 text-white flex flex-col"
        >
            {/* Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-700">
                <h2 id={titleId} className="text-xl font-bold flex items-center [overflow-wrap:anywhere]">
                    <ScanLine size={22} className="mr-2 text-indigo-400" />
                    Attach barcode to {product.name}
                </h2>
                <button
                    aria-label="Close scanner"
                    className="p-2 rounded-full hover:bg-gray-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                    onClick={onClose}
                >
                    <X size={20} />
                </button>
            </div>

            {/* Body */}
            <div className="flex-grow overflow-y-auto p-4 w-full max-w-2xl mx-auto">
                {detected === null ? (
                    <ScannerView
                        supported={supported}
                        cameraActive={cameraActive}
                        cameraError={cameraError}
                        videoRef={videoRef}
                        onStart={() => void startCamera()}
                        onStop={stopCamera}
                    />
                ) : (
                    <>
                        <BarcodeResult detected={detected} />
                        {!code && <p className="text-yellow-500 mb-4">Couldn't read that barcode. Scan again.</p>}
                        {error && (
                            <p className="text-red-500 mb-4" role="alert">
                                {error}
                            </p>
                        )}
                        <div className="flex space-x-2">
                            <button
                                className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50 min-h-12"
                                disabled={saving || !code}
                                onClick={() => void attach()}
                            >
                                {saving ? 'Attaching…' : 'Attach barcode'}
                            </button>
                            <button
                                className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50 min-h-12"
                                disabled={saving}
                                onClick={scanAgain}
                            >
                                Scan again
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default AttachBarcodeModal;
