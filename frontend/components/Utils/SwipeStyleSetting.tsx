import { setSwipeStyle, SwipeStyle, useSwipeStyle } from '@/hooks/useSwipeStyle';
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice';

const OPTIONS: { value: SwipeStyle; label: string; description: string }[] = [
    {
        value: 'ios',
        label: 'iPhone',
        description: 'Swipe a row left to show its edit and delete buttons, then tap one.',
    },
    {
        value: 'android',
        label: 'Android',
        description: 'Swipe a row right to delete it (it asks first), or left to edit it.',
    },
];

// Swipe-style choice for this device. Hidden for a mouse, whose rows have a
// "⋮" menu instead.
const SwipeStyleSetting = () => {
    const isTouch = useIsTouchDevice();
    const swipeStyle = useSwipeStyle();

    if (!isTouch) return null;

    return (
        <fieldset className="mb-6">
            <legend className="text-xl font-bold mb-3">Swipe Style</legend>
            <div className="bg-gray-800 rounded-lg p-2">
                {OPTIONS.map(({ value, label, description }) => (
                    <label key={value} className="flex min-h-12 items-center gap-3 p-2">
                        <input
                            type="radio"
                            name="swipeStyle"
                            className="h-5 w-5 shrink-0 accent-indigo-500"
                            checked={swipeStyle === value}
                            onChange={() => setSwipeStyle(value)}
                        />
                        <span className="min-w-0">
                            <span className="block font-medium">{label}</span>
                            <span className="block text-sm text-gray-400">{description}</span>
                        </span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
};

export default SwipeStyleSetting;
