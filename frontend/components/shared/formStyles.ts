// Shared Tailwind classes for form fields.
export const inputClasses = 'w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white';
export const labelClasses = 'block text-sm font-medium mb-1';

// Dark-theme overrides so the MUI combobox matches the Tailwind inputs
// (bg-gray-700 / border-gray-600 / indigo focus) and the gray-800 cards.
// Each hex is the named token's Tailwind v3 value; v4 defines the palette in
// oklch, so the match with the Tailwind classes is near, not exact.
export const comboboxInputSx = {
    '& .MuiOutlinedInput-root': {
        color: 'white',
        backgroundColor: '#374151', // gray-700
        borderRadius: '0.5rem',
        '& fieldset': { borderColor: '#4b5563' }, // gray-600
        '&:hover fieldset': { borderColor: '#6b7280' }, // gray-500
        '&.Mui-focused fieldset': { borderColor: '#6366f1' } // indigo-500
    },
    '& .MuiSvgIcon-root': { color: '#d1d5db' } // gray-300
};
export const comboboxPaperSx = {
    backgroundColor: '#1f2937', // gray-800
    color: 'white',
    border: '1px solid #4b5563', // gray-600
    '& .MuiAutocomplete-option.Mui-focused': { backgroundColor: '#374151' }, // gray-700
    '& .MuiAutocomplete-option[aria-selected="true"]': { backgroundColor: '#312e81' } // indigo-900
};
