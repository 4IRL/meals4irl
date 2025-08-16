// api.ts - API service functions



const API_BASE_URL = 'http://localhost:8000/api';


// Utility function to get the start of the week (Monday)
export const getWeekStartDate = (date: Date = new Date()): string => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
  const monday = new Date(d.setDate(diff));
  return monday.toISOString().split('T')[0];
};

// API service class
class MealPlannerAPI {
  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${API_BASE_URL}${endpoint}`;

    const config: RequestInit = {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    };

    try {
      const response = await fetch(url, config);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || `HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      console.error(`API request failed for ${endpoint}:`, error);
      throw error;
    }
  }

  // Meal endpoints
  async getMeals(orderByLastAssigned: boolean = true): Promise<Recipe[]> {
    return this.request<Recipe[]>(
      `/meals/?order_by_last_assigned=${orderByLastAssigned}`
    );
  }

  async getMeal(mealId: number): Promise<Recipe> {
    return this.request<Recipe>(`/meals/${mealId}`);
  }

  async createMeal(meal: Omit<Recipe, 'id' | 'created_at' | 'updated_at'>): Promise<Recipe> {
    return this.request<Recipe>('/meals/', {
      method: 'POST',
      body: JSON.stringify(meal),
    });
  }

  // Meal plan endpoints
  async assignMealToSlot(request: AssignMealRequest): Promise<MealPlanResponse> {
    return this.request<MealPlanResponse>('/meal-plan/assign', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async getMealPlanForWeek(weekStartDate: string): Promise<MealPlanResponse[]> {
    return this.request<MealPlanResponse[]>(`/meal-plan/${weekStartDate}`);
  }

  async removeMealAssignment(assignmentId: number): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/meal-plan/assignment/${assignmentId}`, {
      method: 'DELETE',
    });
  }
}

export const mealPlannerAPI = new MealPlannerAPI();

// React hook for API integration
import { useState, useEffect, useCallback } from 'react';
import { Recipe } from './types/MealPlanTypes';

export const useMealPlannerAPI = () => {
  const [meals, setMeals] = useState<Recipe[]>([]);
  const [mealPlan, setMealPlan] = useState<MealPlanResponse[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const currentWeekStart = getWeekStartDate();

  // Load meals from API
  const loadMeals = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const mealsData = await mealPlannerAPI.getMeals();
      setMeals(mealsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load meals');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load meal plan for current week
  const loadMealPlan = useCallback(async (weekStart: string = currentWeekStart) => {
    try {
      setLoading(true);
      setError(null);
      const planData = await mealPlannerAPI.getMealPlanForWeek(weekStart);
      setMealPlan(planData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load meal plan');
    } finally {
      setLoading(false);
    }
  }, [currentWeekStart]);

  // Assign meal to slot
  const assignMeal = useCallback(async (
    day: string,
    mealType: string,
    mealId: number
  ): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);

      const request: AssignMealRequest = {
        day,
        meal_type: mealType,
        meal_id: mealId,
        week_start_date: currentWeekStart,
      };

      const assignment = await mealPlannerAPI.assignMealToSlot(request);

      // Update local meal plan state
      setMealPlan(prev => {
        const filtered = prev.filter(
          p => !(p.day_of_week === day && p.meal_type === mealType)
        );
        return [...filtered, assignment];
      });

      // Reload meals to get updated last_assigned dates
      await loadMeals();

      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign meal');
      return false;
    } finally {
      setLoading(false);
    }
  }, [currentWeekStart, loadMeals]);

  // Remove meal assignment
  const removeMealAssignment = useCallback(async (
    day: string,
    mealType: string
  ): Promise<boolean> => {
    try {
      setLoading(true);
      setError(null);

      const assignment = mealPlan.find(
        p => p.day_of_week === day && p.meal_type === mealType
      );

      if (!assignment) {
        return false;
      }

      await mealPlannerAPI.removeMealAssignment(assignment.id);

      // Update local state
      setMealPlan(prev =>
        prev.filter(p => p.id !== assignment.id)
      );

      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove assignment');
      return false;
    } finally {
      setLoading(false);
    }
  }, [mealPlan]);

  // Get meal for specific slot
  const getMealForSlot = useCallback((day: string, mealType: string): Recipe | null => {
    const assignment = mealPlan.find(
      p => p.day_of_week === day && p.meal_type === mealType
    );
    return assignment?.meal || null;
  }, [mealPlan]);

  // Initial load
  useEffect(() => {
    loadMeals();
    loadMealPlan();
  }, [loadMeals, loadMealPlan]);

  return {
    meals,
    mealPlan,
    loading,
    error,
    assignMeal,
    removeMealAssignment,
    getMealForSlot,
    loadMeals,
    loadMealPlan,
  };
};

// Updated MealPlanner component with API integration
// This shows how to integrate the API calls into your existing component

export const MealPlannerWithAPI: React.FC = () => {
  const {
    meals,
    loading,
    error,
    assignMeal,
    getMealForSlot,
  } = useMealPlannerAPI();

  const [selectedCell, setSelectedCell] = useState<{ day: string, mealType: string } | null>(null);
  const [showSidePanel, setShowSidePanel] = useState<boolean>(false);

  const handleCellClick = (day: string, mealType: string): void => {
    const meal = getMealForSlot(day, mealType);

    if (meal) {
      // Show recipe details (existing functionality)
      // setSelectedRecipe(meal);
      // setShowRecipePanel(true);
    } else {
      setSelectedCell({ day, mealType });
      setShowSidePanel(true);
    }
  };

  const handleMealSelect = async (mealId: number): Promise<void> => {
    if (!selectedCell) return;

    const success = await assignMeal(
      selectedCell.day,
      selectedCell.mealType,
      mealId
    );

    if (success) {
      setShowSidePanel(false);
      setSelectedCell(null);
    }
  };

  const mealTypeColors: Record<string, string> = {
    dairy: 'bg-blue-500',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
  };

  const getCellContent = (day: string, mealType: string): JSX.Element => {
    const meal = getMealForSlot(day, mealType);

    if (meal) {

      return (
        <div className= {`${mealTypeColors[meal.type]} w-full h-full rounded-lg flex items-center justify-center text-white`}>
      <p className="text-sm font-medium" > { meal.title } </p>
        </div>
      );
    }

return (
  <div className= "bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors" >
  <p className="text-sm font-medium" > Add Meal </p>
    </div>
    );
  };

if (loading && meals.length === 0) {
  return (
    <div className= "flex items-center justify-center h-screen bg-gray-900 text-white" >
    <div className="text-center" >
      <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-indigo-500 mx-auto mb-4" > </div>
        < p > Loading meals...</p>
          </div>
          </div>
    );
}

if (error) {
  return (
    <div className= "flex items-center justify-center h-screen bg-gray-900 text-white" >
    <div className="text-center text-red-400" >
      <p className="text-xl mb-2" > Error loading data </p>
        < p > { error } </p>
        </div>
        </div>
    );
}

// Rest of your component remains the same, but now uses API data
return (
  <div className= "flex flex-col h-screen bg-gray-900 text-white" >
  {/* Your existing JSX structure */ }
{/* The key difference is that handleMealSelect now calls the API */ }
{/* and getCellContent gets data from getMealForSlot */ }
</div>
  );
};