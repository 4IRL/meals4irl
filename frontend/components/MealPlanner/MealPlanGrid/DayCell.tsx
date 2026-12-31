import { useId } from 'react';
import dayjs from 'dayjs';

interface DayCellProps {
    date: Date;
    dayOfWeek: string;
    note: string | null;
    onClick: () => void;
}

// A day's weekday, date and note. The note is cut to fit the row; the editor a tap opens shows it whole.
const DayCell = ({ date, dayOfWeek, note, onClick }: DayCellProps) => {
    const noteId = useId();
    const dateText = dayjs(date).format('M/D');

    return (
        <button
            type="button"
            aria-label={`${dayOfWeek} ${dateText}, ${note ? 'edit the note' : 'add a note'}`}
            aria-describedby={note ? noteId : undefined}
            aria-haspopup="dialog"
            title={note ?? undefined}
            className="w-full h-full p-0 leading-tight cursor-pointer bg-gray-800 rounded-lg flex flex-col items-center justify-center border border-gray-700 hover:bg-gray-700 transition-colors"
            onClick={onClick}
        >
            {/* With a note, the weekday and date share a line where they fit. */}
            <span className={note ? 'max-w-full flex flex-wrap items-baseline justify-center gap-x-1' : 'flex flex-col items-center'}>
                <span className="font-medium">
                    <span className="sm:hidden">{dayOfWeek.slice(0, 3)}</span>
                    <span className="hidden sm:inline">{dayOfWeek}</span>
                </span>
                <span className="text-sm leading-tight font-normal text-gray-400">{dateText}</span>
            </span>
            {note && (
                <span id={noteId} className="w-full shrink-0 px-1 text-center text-xs leading-tight font-normal text-amber-200 line-clamp-1 tall:line-clamp-2 [overflow-wrap:anywhere] lg:text-sm">
                    {note}
                </span>
            )}
        </button>
    );
};

export default DayCell;
