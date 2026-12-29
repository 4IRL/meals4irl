import { Check } from 'lucide-react';

import { primaryButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';

type ConfirmToggleProps = {
    confirmed: boolean;
    onChange: (confirmed: boolean) => void;
    // What is being confirmed, for screen readers ("Confirm: 60 g flour in step 2").
    subject: string;
    label?: string;
    disabled?: boolean;
};

// Stays in place once pressed, so focus is not lost and a wrong tap can be taken back.
const ConfirmToggle = ({ confirmed, onChange, subject, label = 'Confirm', disabled = false }: ConfirmToggleProps) => (
    <button
        type="button"
        aria-pressed={confirmed}
        aria-label={`${label}: ${subject}`}
        disabled={disabled}
        className={confirmed ? secondaryButtonClasses : primaryButtonClasses}
        onClick={() => onChange(!confirmed)}
    >
        {confirmed && <Check size={18} aria-hidden="true" />}
        {confirmed ? 'Confirmed' : label}
    </button>
);

export default ConfirmToggle;
