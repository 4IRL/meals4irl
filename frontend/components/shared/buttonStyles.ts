// Shared Tailwind classes for buttons on the recipe screens. Every button is at least 48 px high (U14).
const buttonClasses = 'min-h-12 px-4 py-2 rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
export const primaryButtonClasses = `${buttonClasses} bg-indigo-600 text-white hover:bg-indigo-700`;
export const secondaryButtonClasses = `${buttonClasses} bg-gray-700 text-white border border-gray-600 hover:bg-gray-600`;
export const iconButtonClasses = 'min-h-12 min-w-12 shrink-0 p-0 rounded-full bg-transparent inline-flex items-center justify-center hover:bg-gray-700 disabled:opacity-50';
