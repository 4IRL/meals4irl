import { useEffect, useId, useRef, useState } from 'react';
import { ScanLine, X } from 'lucide-react';

import ScannerView from './ScanModal/ScannerView';
import BarcodeResult from './ScanModal/BarcodeResult';
import { useCamera } from '@/hooks/useCamera';
import { useScanLoop } from '@/hooks/useScanLoop';
import { productsAPI } from '@/api/productsAPI';
import { APIError } from '@/api/baseAPI';
import { Product } from '@/types/MealPlanTypes';

// Attach and Move share the primary slot, so they share its look (U14: min-h-12).
const primaryButtonClass =
    'bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50 min-h-12';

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
    // Another Product that already owns the scanned code (DD-18); only Move overrides it.
    const [owner, setOwner] = useState<Product | null>(null);
    const [checking, setChecking] = useState<boolean>(false);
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

    // Look the code up as soon as it is detected, so a conflict shows before any Attach.
    useEffect(() => {
        if (!code) return;
        let cancelled = false;
        setChecking(true);
        void (async () => {
            try {
                const result = await productsAPI.getProductByBarcode(code);
                if (!cancelled && result && result.id !== product.id) setOwner(result);
            } catch (err) {
                if (!cancelled) console.error('Barcode owner lookup error:', err);
            } finally {
                if (!cancelled) setChecking(false);
            }
        })();
        return () => {
            cancelled = true;
            setChecking(false);
            // An owner found for the previous code never carries over to a new one.
            setOwner(null);
        };
    }, [code, product.id]);

    const attach = async () => {
        if (saving || !detected || !code) return;
        setError(null);
        setSaving(true);
        try {
            await productsAPI.updateProduct(product.id, { barcode: code, format: detected.format });
        } catch (err) {
            if (err instanceof APIError && err.status === 409) {
                // A 409 at Attach time (a race, or a failed scan-time lookup): show the conflict; only Move overrides it.
                console.warn('Attach barcode conflict:', err);
                let found: Product | null = null;
                try {
                    found = await productsAPI.getProductByBarcode(code);
                } catch (lookupErr) {
                    console.error('Barcode owner lookup error:', lookupErr);
                }
                if (!mountedRef.current) return;
                if (found && found.id !== product.id) {
                    setOwner(found);
                } else {
                    setError(`${err.message} This product was not changed.`);
                }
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

    // The explicit override: take the barcode from its owner and put it on this product.
    const move = async () => {
        if (saving || !detected || !code) return;
        setError(null);
        setSaving(true);
        try {
            await productsAPI.moveBarcode(product.id, { barcode: code, format: detected.format });
        } catch (err) {
            console.error('Move barcode error:', err);
            if (mountedRef.current) {
                setError(`Could not move barcode: ${err instanceof Error ? err.message : String(err)}`);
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
        setOwner(null);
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
                <h2 id={titleId} className="min-w-0 text-xl font-bold flex items-center [overflow-wrap:anywhere]">
                    <ScanLine size={22} className="shrink-0 mr-2 text-indigo-400" />
                    Attach barcode to {product.name}
                </h2>
                <button
                    aria-label="Close scanner"
                    className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700 transition-colors disabled:opacity-50"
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
                        {owner && (
                            <p className="text-yellow-500 mb-4 [overflow-wrap:anywhere]" role="alert">
                                Barcode {code} already belongs to {owner.name}
                                {owner.brand ? ` (${owner.brand})` : ''}.
                            </p>
                        )}
                        {error && (
                            <p className="text-red-500 mb-4" role="alert">
                                {error}
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            {owner ? (
                                <button
                                    className={primaryButtonClass}
                                    disabled={saving}
                                    onClick={() => void move()}
                                >
                                    {saving ? 'Moving…' : `Move barcode to ${product.name}`}
                                </button>
                            ) : (
                                <button
                                    className={primaryButtonClass}
                                    disabled={saving || checking || !code}
                                    onClick={() => void attach()}
                                >
                                    {saving ? 'Attaching…' : checking ? 'Checking…' : 'Attach barcode'}
                                </button>
                            )}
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
