import { ScannedBarcode } from '@/hooks/useScanLoop';

// Small chip showing the captured code + detector format. Ported from
// barcode-scanner's BarcodeResult.jsx, restyled to the Tailwind dark theme.
const BarcodeResult = ({ detected }: { detected: ScannedBarcode }) => (
    <div className="bg-gray-800 rounded-lg px-4 py-2 mb-4 flex items-baseline border border-gray-700">
        <span className="text-xs uppercase tracking-widest text-gray-400 mr-3">
            {detected.format.replace(/_/g, ' ')}
        </span>
        <span className="min-w-0 font-mono text-lg [overflow-wrap:anywhere]">{detected.value}</span>
    </div>
);

export default BarcodeResult;
