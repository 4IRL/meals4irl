import { useEffect, useState } from "react";

// TODO: Figure out how to import these types correctly using aliases
import { MealPlan, MealPlanCreate, Recipe, RecipeKind, User } from '../../types/MealPlanTypes.ts';
import { daysOfWeek, undefinedRecipeKindColor } from '../../assets/constants.ts';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid.tsx';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from "./RecipePanel/_RecipePanel.tsx";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal.tsx";
import { usersAPI } from "../../apiServiceClasses/usersAPI.ts";
import { recipesAPI } from "../../apiServiceClasses/recipesAPI.ts";
import { mealPlanAPI } from "../../apiServiceClasses/mealPlanAPI.ts";

type MealPlannerProps = {
    fetchUsers: () => void;
    fetchRecipeKinds: () => void;
    users: User[];
    recipeKinds: RecipeKind[];
};

const MealPlanner = ({ fetchRecipeKinds, recipeKinds }: MealPlannerProps) => {
    const [recipes, setRecipes] = useState<Recipe[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [mealPlans, setMealPlans] = useState<MealPlan[]>([]);

    // Assigning or Creating meals
    const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
    const [showCreateRecipeModal, setShowCreateRecipeModal] = useState<boolean>(false);

    // Read or Update meals
    const [selectedCell, setSelectedCell] = useState<MealPlan | MealPlanCreate | null>(null);

    // Recipe Panel
    const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
    const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const findDateWeekStartsWith = () => {
        const today = new Date();
        const thisSunday = new Date();
        const day: number = today.getDay();
        thisSunday.setDate(today.getDate() - day);
        return thisSunday;
    }
    // TODO: setDateWeekStartsWith from toggle left-right week selector
    const [dateWeekStartsWith, setDateWeekStartsWith] = useState<Date>(findDateWeekStartsWith())

    // Once user selects a meal from the side panel list, adjust the corresponding MealPlan Object accordingly
    const handleMealSelect = async (recipe_id: number, user_id?: number): Promise<void> => {
        if (selectedCell) {
            console.log("Assigning recipe: ", recipe_id, " to ", selectedCell.mealOfDay, " for ", selectedCell.date)

            if (user_id) {
                // TODO: Assign different mealPlans to each user
            }
            // const mealPlanCell: MealPlan | undefined = getMealCell(day, mealOfDay);

            // if (selectedCell) {
            //     const key = `${selectedCell.day}-${selectedCell.mealType}`;
            //     setMealPlan({
            //         ...mealPlan,
            //         [key]: recipe_id
            //     });
            //     setShowMealSelectionPanel(false);
            // }

            // setLoading(true);
            // // Check if a recipe is already assigned to currently selected dayOfWeek and mealOfDay (selectedCell)
            // const selectedMealPlan: MealPlan | null = selectedCell;
            // if (selectedCell is MealPlan) {
            //     const assignedRecipeID: number | undefined = selectedMealPlan?.id;
            // }
            if (!user_id) {
                users.map(async (user: User) => {
                    try {
                        await mealPlanAPI.createMealPlan(
                            {
                                date: selectedCell.date,
                                mealOfDay: selectedCell.mealOfDay,
    
                                recipe_id: recipe_id,
                                user_id: user.id,
                            }
                        );
                        await fetchMealPlans();
                        closeAllPanels();
                    } catch (error) {
                        console.error('Error handling meal plan item:', error);
    
                    }
                })
            }
        }
    };

    // If user had a meal selected and elects to change it, close recipe panel and offer selection panel
    const handleChangeMeal = (): void => {
        setShowRecipePanel(false);
        setShowMealSelectionPanel(true);
    };

    const closeAllPanels = (): void => {
        setShowMealSelectionPanel(false);
        setShowRecipePanel(false);
        setShowCreateRecipeModal(false);
    };

    const getRecipeFromId = (recipe_id: number): Recipe | null => {
        if (recipe_id === 0) return null;
        return recipes.find(recipe => {
            return recipe.id === recipe_id
        }) ?? null
    }

    const getMealPlan = (dayOfWeek: string, mealOfDay: string): MealPlan | null => {
        return mealPlans.find(cell => {
            let cellDate: Date = new Date(cell.date);
            // Even though ^Date, v string
            // console.log(typeof cell.date)
            // Hence "typecasting...sorta" to Date
            const year = cellDate.getUTCFullYear();
            const month = cellDate.getMonth();
            const cellDay = cellDate.getDate();
            const mealPlanDay = new Date(year, month, cellDay + 1);

            return daysOfWeek[mealPlanDay.getDay()] == dayOfWeek && cell.mealOfDay == mealOfDay
        }) ?? null;
    }

    const getRecipeKindColorFromRecipe = (recipe: Recipe): string => {
        if (recipe == null) return '';
        const kind = recipeKinds.find(recipeKind => recipeKind.id === recipe.recipe_kind_id);
        const recipeKindColor = kind ? kind.color : undefinedRecipeKindColor;
        return recipeKindColor
    }

    const fetchRecipes = async () => {
        try {
            // const recipeTitlesAndKindIds = await recipesAPI.getRecipeTitlesAndKindIds();
            const recipes = await recipesAPI.getRecipes();
            setRecipes(recipes);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load recipes');
            console.error('Load recipes error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const fetchUsers = async () => {
        try {
            const users = await usersAPI.getUsers();
            setUsers(users);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load users');
            console.error('Load user error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const fetchMealPlans = async () => {
        try {
            const mealPlans = await mealPlanAPI.getMealPlansDateBounded(dateWeekStartsWith);
            setMealPlans(mealPlans);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load meal plan');
            console.error('Load meal plan error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    // Close any panels if Escape key is pressed (not really needed in final touchscreen-based app)
    useEffect(() => {
        const handleEsc = (event: { key: string; }) => {
            if (event.key === 'Escape') {
                closeAllPanels();
            }
        };

        window.addEventListener('keydown', handleEsc);

        return () => {
            window.removeEventListener('keydown', handleEsc);
        };
    }, []);

    // TODO: Close all panels if user clicks outside of them
    // https://react.dev/reference/react/useRef
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const mealSelectionPanel = document.getElementById('mealSelectionPanelHeader');
            const recipePanel = document.getElementById('recipePanelHeader');

            if (mealSelectionPanel && !mealSelectionPanel.contains(event.target as Node) &&
                recipePanel && !recipePanel.contains(event.target as Node)) {
                closeAllPanels();
            }
        };

        window.addEventListener('click', handleClickOutside);

        return () => {
            window.removeEventListener('click', handleClickOutside);
        };
    }, []);

    // Initialize on-load
    useEffect(() => {
        fetchRecipes();
        fetchUsers();
        fetchMealPlans();
        fetchRecipeKinds();
    }, []);

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            <MealPlanGrid
                setShowMealSelectionPanel={setShowMealSelectionPanel}
                setShowRecipePanel={setShowRecipePanel}
                setSelectedCell={setSelectedCell}
                setSelectedRecipe={setSelectedRecipe}
                getRecipeFromId={getRecipeFromId}
                getMealPlan={getMealPlan}
                getRecipeKindColor={getRecipeKindColorFromRecipe}
                dateWeekStartsWith={dateWeekStartsWith}
            />

            {/* Meal Selection Side Panel */}
            {showMealSelectionPanel && (() => {
                const numDayOfWeek: number = selectedCell?.date.getDay() ?? 0;
                const mealOfDay: string = selectedCell?.mealOfDay ?? '';
                return (
                    <MealSelectionPanel
                        setShowMealSelectionPanel={setShowMealSelectionPanel}
                        selectMeal={handleMealSelect}
                        setShowCreateRecipeModal={setShowCreateRecipeModal}
                        getRecipeKindColor={getRecipeKindColorFromRecipe}
                        recipes={recipes}
                        dayOfWeek={daysOfWeek[numDayOfWeek]}
                        mealOfDay={mealOfDay}
                    />
                );
            })()}

            {/* Recipe Details Bottom Panel */}
            {showRecipePanel && selectedRecipe && (() => {
                return (
                    <RecipePanel
                        hidePanel={setShowRecipePanel}
                        changeMeal={handleChangeMeal}
                        getRecipeKindColor={getRecipeKindColorFromRecipe}
                        recipe={selectedRecipe}
                    />
                )
            })()}

            {/* Add Recipe Modal */}
            {showCreateRecipeModal && (
                <CreateRecipeModal
                    setShowCreateRecipeModal={setShowCreateRecipeModal}
                    fetchRecipes={fetchRecipes}
                    recipeKinds={recipeKinds}
                />
            )}
        </div>
    )
};

export default MealPlanner;