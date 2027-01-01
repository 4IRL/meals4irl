import { Recipe, User } from '@/types/MealPlanTypes';

interface MealPlanCellProps {
    handleCellClick: (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string, user_id?: number) => void
    dateWeekStartsWith: Date;
    dayOffset: number;
    mealOfDay: string;
    recipe: Recipe | null;
    recipeKindColor?: string;
    leftover?: boolean;
    // Whose box this is when the slot holds separate meals; left out for a shared one.
    person?: User;
}

const MealPlanCell = ({ handleCellClick, dateWeekStartsWith, dayOffset, mealOfDay, recipe, recipeKindColor, leftover = false, person }: MealPlanCellProps) => {

    const weekStart: Date = new Date(dateWeekStartsWith);
    const cellDate: Date = weekStart
    cellDate.setDate(weekStart.getDate() + dayOffset)
    // A leftover shows "<abbreviation> LO", or "<title> LO" when the recipe has
    // no abbreviation (`||` also covers a blank one).
    const recipeTitle: string | undefined = recipe
        ? (leftover ? `${recipe.abbreviation || recipe.title} LO` : recipe.title)
        : undefined;

    // Half a cell is too narrow for most titles on a phone, so it shows the abbreviation there.
    const shortTitle = person && !leftover ? recipe?.abbreviation : undefined;

    // A person's box takes the name out of the lines a whole cell has, so both are as high.
    const size = person ? 'flex-1 basis-10 min-w-0 flex-col' : 'w-full h-full';
    const lines = person ? 'line-clamp-1 tall:line-clamp-2 lg:line-clamp-2' : 'line-clamp-2 tall:line-clamp-3';
    const textClass = `min-w-0 max-w-full text-center text-xs leading-tight font-medium ${lines} [overflow-wrap:anywhere] sm:text-sm lg:text-base`;
    const name = person && <p className="max-w-full shrink-0 truncate text-xs leading-tight opacity-90 lg:text-sm">{person.name}</p>;

    if (recipe && recipeKindColor) {
        return (
            <div
                className={`${size} overflow-hidden p-1 rounded-lg flex items-center justify-center cursor-pointer text-white`}
                style={{ backgroundColor: `${recipeKindColor}` }}
                // The title is cut to fit the row; the recipe panel shows it whole.
                title={person ? `${person.name}: ${recipeTitle}` : recipeTitle}
                onClick={() => handleCellClick(cellDate, mealOfDay, recipe, recipeKindColor, person?.id)}
            >
                {name}
                <p className={textClass}>
                    {shortTitle ? <><span className="sm:hidden">{shortTitle}</span><span className="hidden sm:inline">{recipeTitle}</span></> : recipeTitle}
                </p>
            </div>
        );
    }

    return (
        <div
            className={`bg-gray-700 ${size} overflow-hidden p-1 rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors`}
            title={person && `${person.name}: Add Meal`}
            onClick={() => handleCellClick(cellDate, mealOfDay, undefined, undefined, person?.id)}
        >
            {name}
            <p className={textClass}>Add Meal</p>
        </div>
    );
}

export default MealPlanCell;
