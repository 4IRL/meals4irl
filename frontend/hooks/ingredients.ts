import { useState, useEffect, useCallback } from 'react';
import { Ingredient, IngredientCreate } from '../types/MealPlanTypes';
import { ingredientsAPI } from '../apiServiceClasses/ingredientsAPI';

export const ingredientsAPIHook = () => {
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<boolean>(false);

    const createIngredient = useCallback(async (formData: Ingredient): Promise<Ingredient | null> => {
        try {
            setLoading(true);
            setError(null);
            setSuccess(false);

            // Format form data for API request
            const apiRequestData: IngredientCreate = {
                name: formData.name.trim(),
                
                // Convert arrays to JSON strings for backend storage
                qualifiers: JSON.stringify(
                    Array.isArray(formData.qualifiers)
                        ? formData.qualifiers.filter(ingredient => ingredient.trim())
                        : []
                )
            };

            const newMeal = await ingredientsAPI.createIngredient(apiRequestData);

            setSuccess(true);
            return newMeal;
        } catch (err) {            
            setError(err instanceof Error ? err.message : 'Failed to create meal');
            console.error('Create meal error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    const resetState = useCallback(() => {
        setError(null);
        setSuccess(false);
    }, []);

    const loadIngredients = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const data = await ingredientsAPI.getIngredients();
            setIngredients(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load ingredients');
            console.error('Load ingredients error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadIngredients();
    }, [loadIngredients]);

    return {
        ingredients,
        loading,
        error,
        createIngredient,
        reload: loadIngredients,
        resetState
    };
}
