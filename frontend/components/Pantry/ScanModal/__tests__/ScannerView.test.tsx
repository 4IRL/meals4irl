import { render, screen } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';

import ScannerView from '@/components/Pantry/ScanModal/ScannerView';

// ScannerView is a pure presentational component (no hooks of its own), so it
// is rendered directly with prop combinations rather than through ScanModal —
// letting these tests reach branches ScanModal.test.tsx's useCamera mock
// (always `supported: true, cameraError: null`) never exercises.
function renderView(overrides: Partial<React.ComponentProps<typeof ScannerView>> = {}) {
    return render(
        <ScannerView
            supported={true}
            cameraActive={false}
            cameraError={null}
            videoRef={{ current: null }}
            onStart={vi.fn()}
            onStop={vi.fn()}
            {...overrides}
        />
    );
}

describe('ScannerView', () => {
    it('shows the unsupported-browser message when supported is false', () => {
        renderView({ supported: false });

        expect(
            screen.getByText('Barcode scanning is not supported in this browser.')
        ).toBeInTheDocument();
        // The camera-off / Start Camera controls should not render in this branch.
        expect(screen.queryByRole('button', { name: /Start Camera/i })).not.toBeInTheDocument();
    });

    it('renders the camera error text when the camera is off and an error is set', () => {
        renderView({ cameraActive: false, cameraError: 'Camera access was denied.' });

        expect(screen.getByText('Camera access was denied.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Start Camera/i })).toBeInTheDocument();
    });

    it('hides the camera error once the camera is active again', () => {
        renderView({ cameraActive: true, cameraError: 'Camera access was denied.' });

        expect(screen.queryByText('Camera access was denied.')).not.toBeInTheDocument();
    });

    it('renders no error text when the camera is off and there is no error', () => {
        const { container } = renderView({ cameraActive: false, cameraError: null });

        expect(container.querySelector('p.text-red-500')).not.toBeInTheDocument();
    });
});
