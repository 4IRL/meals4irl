import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import AttachBarcodeModal from '@/components/Pantry/AttachBarcodeModal';
import { APIError } from '@/api/baseAPI';
import { productsAPI } from '@/api/productsAPI';
import { Product } from '@/types/MealPlanTypes';

// The camera/scan-loop hooks are device-bound; tests drive the modal by
// controlling what useScanLoop reports as detected (ScanModal.test.tsx's pattern).
const scanState: { detected: { value: string; format: string } | null } = { detected: null };
const clearDetected = vi.fn();
const startCamera = vi.fn();
const stopCamera = vi.fn();

vi.mock('@/hooks/useCamera', () => ({
    useCamera: () => ({
        cameraActive: false,
        supported: true,
        cameraError: null,
        videoRef: { current: null },
        detectorRef: { current: null },
        startCamera,
        stopCamera
    })
}));

vi.mock('@/hooks/useScanLoop', () => ({
    useScanLoop: () => ({ detected: scanState.detected, clearDetected })
}));

vi.mock('@/api/productsAPI', () => ({
    productsAPI: { updateProduct: vi.fn(), getProductByBarcode: vi.fn() }
}));

const mockedProducts = vi.mocked(productsAPI);

const strawberries: Product = {
    id: 5,
    name: 'Strawberries',
    brand: null,
    barcode: null,
    format: null,
    containerSize: 1,
    containerUnit: 'ozm',
    ingredient_id: null,
    store_id: null,
    storeOrder: null
};

const scannedCode = '033383000016';
const conflictDetail = `Product with barcode '${scannedCode}' already exists.`;

function renderModal() {
    const props = { onClose: vi.fn(), refreshPantry: vi.fn() };
    render(<AttachBarcodeModal product={strawberries} {...props} />);
    return props;
}

function clickAttach() {
    fireEvent.click(screen.getByRole('button', { name: 'Attach barcode' }));
}

describe('AttachBarcodeModal', () => {
    beforeEach(() => {
        scanState.detected = null;
        clearDetected.mockReset();
        startCamera.mockReset();
        stopCamera.mockReset();
        mockedProducts.updateProduct.mockReset();
        mockedProducts.getProductByBarcode.mockReset();
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it('auto-starts the camera and shows the heading and scanner on open', () => {
        renderModal();

        expect(startCamera).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('heading', { name: 'Attach barcode to Strawberries' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Start Camera/i })).toBeInTheDocument();
    });

    it('shows the scanned code with Attach and Scan again, without saving yet', () => {
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        renderModal();

        expect(screen.getByText(scannedCode)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Attach barcode' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Scan again' })).toBeInTheDocument();
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
    });

    it('attaches the barcode, then refreshes the pantry and closes', async () => {
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockResolvedValue({ ...strawberries, barcode: scannedCode, format: 'upc_a' });
        const { onClose, refreshPantry } = renderModal();

        clickAttach();

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(5, { barcode: scannedCode, format: 'upc_a' });
        expect(refreshPantry).toHaveBeenCalledTimes(1);
        expect(refreshPantry.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0]);
    });

    it('locks Attach, Scan again, close and Escape while saving', async () => {
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        let resolvePut: (product: Product) => void = () => {};
        mockedProducts.updateProduct.mockReturnValueOnce(
            new Promise(resolve => {
                resolvePut = resolve;
            })
        );
        const { onClose } = renderModal();

        clickAttach();

        const attachingButton = await screen.findByRole('button', { name: 'Attaching…' });
        expect(attachingButton).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Scan again' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Close scanner' })).toBeDisabled();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        await act(async () => {
            resolvePut({ ...strawberries, barcode: scannedCode, format: 'upc_a' });
        });
    });

    it('names the owning product on a 409 and changes nothing', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockRejectedValue(new APIError(conflictDetail, 409));
        mockedProducts.getProductByBarcode.mockResolvedValue({
            ...strawberries,
            id: 9,
            name: 'Frozen Strawberries',
            brand: 'Dole',
            barcode: scannedCode
        });
        const { onClose, refreshPantry } = renderModal();

        clickAttach();

        expect(
            await screen.findByText(
                `Barcode ${scannedCode} already belongs to Frozen Strawberries (Dole). This product was not changed.`
            )
        ).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledWith(scannedCode);
        expect(warnSpy).toHaveBeenCalledWith('Attach barcode conflict:', expect.any(APIError));
        expect(refreshPantry).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('falls back to the server detail when the owner lookup throws', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockRejectedValue(new APIError(conflictDetail, 409));
        mockedProducts.getProductByBarcode.mockRejectedValue(new Error('boom'));
        renderModal();

        clickAttach();

        expect(await screen.findByText(`${conflictDetail} This product was not changed.`)).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledTimes(1);
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledWith(scannedCode);
    });

    it('falls back to the server detail when no owner is found', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockRejectedValue(new APIError(conflictDetail, 409));
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        renderModal();

        clickAttach();

        expect(await screen.findByText(`${conflictDetail} This product was not changed.`)).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledTimes(1);
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledWith(scannedCode);
    });

    it('reports a non-409 failure without an owner lookup', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockRejectedValue(new APIError('Product not found.', 404));
        renderModal();

        clickAttach();

        expect(await screen.findByText('Could not attach barcode: Product not found.')).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).not.toHaveBeenCalled();
    });

    it('Scan again clears the error and restarts the scan without saving', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scanState.detected = { value: scannedCode, format: 'upc_a' };
        mockedProducts.updateProduct.mockRejectedValue(new APIError('Product not found.', 404));
        renderModal();

        clickAttach();
        const errorText = 'Could not attach barcode: Product not found.';
        expect(await screen.findByText(errorText)).toBeInTheDocument();
        startCamera.mockClear();
        clearDetected.mockClear();
        mockedProducts.updateProduct.mockClear();

        fireEvent.click(screen.getByRole('button', { name: 'Scan again' }));

        expect(screen.queryByText(errorText)).not.toBeInTheDocument();
        expect(clearDetected).toHaveBeenCalledTimes(1);
        expect(startCamera).toHaveBeenCalledTimes(1);
        expect(clearDetected.mock.invocationCallOrder[0]).toBeLessThan(startCamera.mock.invocationCallOrder[0]);
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
    });

    it('never sends a whitespace-only detection', () => {
        scanState.detected = { value: '   ', format: 'upc_a' };
        renderModal();

        expect(screen.getByText("Couldn't read that barcode. Scan again.")).toBeInTheDocument();
        const attachButton = screen.getByRole('button', { name: 'Attach barcode' });
        expect(attachButton).toBeDisabled();
        fireEvent.click(attachButton);
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
    });

    it('trims the detected value before attaching', async () => {
        scanState.detected = { value: ` ${scannedCode} `, format: 'upc_a' };
        mockedProducts.updateProduct.mockResolvedValue({ ...strawberries, barcode: scannedCode, format: 'upc_a' });
        const { onClose } = renderModal();

        clickAttach();

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(5, { barcode: scannedCode, format: 'upc_a' });
    });

    it('the close button dismisses the modal', () => {
        const { onClose } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('Escape dismisses the modal', () => {
        const { onClose } = renderModal();

        fireEvent.keyDown(window, { key: 'Escape' });

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('is a modal dialog labelled by its heading', () => {
        renderModal();

        const dialog = screen.getByRole('dialog', { name: 'Attach barcode to Strawberries' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
    });
});
