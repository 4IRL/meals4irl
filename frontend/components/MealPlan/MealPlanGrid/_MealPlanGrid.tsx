import { JSX, useState } from "react";
import { Calendar, Coffee, Moon, Sun, ChevronRight } from 'lucide-react';

// TODO: Figure out how to import these types correctly using aliases
import { ColumnInfo, HiddenColumnsState } from '../../../types/UITypes.ts';
import { days, mealCategoryColors, mealsOfDay } from '../../../assets/constants.ts';

type MealPlanGridProps = {
    mealPlan: , 
    setSelectedCell: , 
    showMealSelectionPanel: , 
    setShowMealSelectionPanel: , 
    showRecipePanel: , 
    setShowRecipePanel: , 
    setSelectedRecipe: 
}

function MealPlanGrid({ mealPlan, setSelectedCell, showMealSelectionPanel, setShowMealSelectionPanel, showRecipePanel, setShowRecipePanel, setSelectedRecipe }: MealPlanGridProps) {

    // Start with all columns visible
    const [hiddenColumns, setHiddenColumns] = useState<HiddenColumnsState>({
        days: false,
        Breakfast: false,
        Lunch: false,
        Dinner: false
    });

    const headerIcons: Record<string, JSX.Element> = {
        days: <Calendar size={20} />,
        Breakfast: <Coffee size={20} />,
        Lunch: <Sun size={20} />,
        Dinner: <Moon size={20} />
    };

    const getCellContent = (day: string, mealType: string): JSX.Element => {
        const key = `${day}-${mealType}`;
        const meal = mealPlan[key];

        if (meal) {
            return (
                <div className={`${mealCategoryColors[meal.type]} w-full h-full rounded-lg flex items-center justify-center text-white`}>
                    <p className="text-sm font-medium">{meal.title}</p>
                </div>
            );
        }

        return (
            <div className="bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors">
                <p className="text-sm font-medium">Add Meal</p>
            </div>
        );
    };

    const getColumnWidth = (column: string): string => {
        if (hiddenColumns[column]) return 'w-16';
        return 'flex-1';
    };

    const toggleColumn = (column: string): void => {
        setHiddenColumns({
            ...hiddenColumns,
            [column]: !hiddenColumns[column]
        });
    };

    const getVisibleColumns = (): ColumnInfo[] => {
        const columns: ColumnInfo[] = [];
        columns.push({ id: 'days', label: 'Days', hidden: hiddenColumns.days });

        mealsOfDay.forEach(type => {
            columns.push({
                id: type,
                label: type,
                hidden: hiddenColumns[type]
            });
        });

        return columns;
    };

    // If no meal is selected, offer user opportunity to assign or create new meal. If meal is selected, offer user recipe or ability to edit selection
    const handleCellClick = (day: string, mealType: string): void => {
        const key = `${day}-${mealType}`;
        const meal = mealPlan[key];

        // Only one panel open at a time
        if (showRecipePanel) return;
        if (showMealSelectionPanel) return;

        if (meal) {
            setSelectedCell({ day, mealType });
            setSelectedRecipe(meal);
            setShowRecipePanel(true);
        } else {
            setSelectedCell({ day, mealType });
            setShowMealSelectionPanel(true);
        }
    };

    return (
        <div className="h-full flex flex-col overflow-hidden">
            <div id="mealsHeader" className="flex mb-6 space-x-4">
                {getVisibleColumns().map((column) => (
                    <div
                        key={column.id}
                        className={`${getColumnWidth(column.id)} h-16 transition-all duration-300 ease-in-out`}
                    >
                        <div
                            className="h-full bg-gray-800 rounded-lg flex items-center justify-center cursor-pointer border border-gray-700 hover:bg-gray-700"
                            onClick={() => toggleColumn(column.id)}
                        >
                            {column.hidden ? headerIcons[column.id] : <p className="font-medium">{column.label}</p>}
                            <ChevronRight className={`ml-1 h-4 w-4 transition-transform ${column.hidden ? '' : 'rotate-90'}`} />
                        </div>
                    </div>
                ))}
            </div>

            <div className="flex-grow flex flex-col overflow-y-auto" style={{ gap: '0.5rem' }}>
                {days.map((day, dayIndex) => (
                    <div key={`row-${dayIndex}`} className="flex space-x-2 flex-1 min-h-0">
                        {/* Day cell */}
                        <div className={`${getColumnWidth('days')} transition-all duration-300 ease-in-out`}>
                            {!hiddenColumns.days && (
                                <div className="h-full bg-gray-800 rounded-lg flex items-center justify-center border border-gray-700">
                                    <p className="font-medium">{day}</p>
                                </div>
                            )}
                        </div>

                        {/* Meal cells */}
                        {mealsOfDay.map((type, typeIndex) => (
                            <div
                                key={`${day}-${type}`}
                                className={`${getColumnWidth(type)} transition-all duration-300 ease-in-out`}
                            >
                                {!hiddenColumns[type] && (
                                    <div
                                        className="h-full cursor-pointer"
                                        onClick={() => handleCellClick(day, type)}
                                    >
                                        {getCellContent(day, type)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    )
}

export default MealPlanGrid;