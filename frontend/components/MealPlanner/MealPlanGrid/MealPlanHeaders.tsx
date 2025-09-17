import { JSX } from 'react';
import { MealPlan, Recipe } from '../../../types/MealPlanTypes.ts';
import { HiddenColumnsState } from '../../../types/UITypes.ts';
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
            className={`${getColumnWidth(columnName)} h-16 transition-all duration-300 ease-in-out`}
        >
            <div
                className="h-full bg-gray-800 rounded-lg flex items-center justify-center cursor-pointer border border-gray-700 hover:bg-gray-700"
                onClick={() => toggleColumnDisplay(columnName)}
            >
                {hideColumn ? headerIcons[columnName] :
                    <p className="font-medium">{columnName}</p>}
                <ChevronRight className={`ml-1 h-4 w-4 transition-transform ${hideColumn ? '' : 'rotate-90'}`} />
            </div>
        </div>
    );
}

export default MealPlanHeader;