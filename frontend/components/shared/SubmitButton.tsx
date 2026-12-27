import { ReactNode } from 'react';
import CircularProgress from '@mui/material/CircularProgress';

type SubmitButtonProps = {
    loading: boolean;
    children: ReactNode;
    className?: string;
};

// The four create modals carried this markup verbatim. Sharing it keeps the
// disabled-while-loading rule and the spinner from drifting apart, and gives
// the modals one place to change how a submit-in-flight looks.
const SubmitButton = ({ loading, children, className = '' }: SubmitButtonProps) => (
    <button
        type="submit"
        disabled={loading}
        className={`min-h-12 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
    >
        {loading && <CircularProgress size={16} color="inherit" />}
        {children}
    </button>
);

export default SubmitButton;
