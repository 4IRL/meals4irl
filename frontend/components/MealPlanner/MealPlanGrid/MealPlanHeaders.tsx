import { JSX } from 'react';
import { HiddenColumnsState } from '@/types/UITypes';
import { Calendar, Coffee, Moon, Sun, ChevronRight } from 'lucide-react';

interface MealPlanHeaderProps {
    getColumnWidth: (columnName: string) => string;
    setHiddenColumns: (boolObj: HiddenColumnsState) => void;
    hiddenColumns: HiddenColumnsState;
    hideColumn: boolean;
    columnName: string;
}

function MealPlanHeader({ getColumnWidth, setHiddenColumns, hiddenColumns, hideColumn, columnName }: MealPlanHeaderProps) {
    const headerIcons: Record<string, JSX.Element> = {
        Days: <Calendar size={20} />,
        Breakfast: <Coffee size={20} />,
        Lunch: <Sun size={20} />,
        Dinner: <Moon size={20} />
    };


    const toggleColumnDisplay = (columnName: string): void => {
        setHiddenColumns({
            ...hiddenColumns,
            [columnName]: !hideColumn
        });
    };

    return (
        <div
            className={`${getColumnWidth(columnName)} h-12 lg:h-16 transition-all duration-300 ease-in-out`}
        >
            <div
                className="h-full bg-gray-800 rounded-lg flex flex-col items-center justify-center text-xs cursor-pointer sm:flex-row sm:text-base border border-gray-700 hover:bg-gray-700"
                onClick={() => toggleColumnDisplay(columnName)}
            >
                {hideColumn ? headerIcons[columnName] :
                    <p className="font-medium">{columnName}</p>}
                <ChevronRight className={`h-4 w-4 sm:ml-1 transition-transform ${hideColumn ? '' : 'rotate-90'}`} />
            </div>
        </div>
    );
}

export default MealPlanHeader;