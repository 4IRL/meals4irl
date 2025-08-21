import { useState, useEffect, useCallback } from 'react';
import { ingredientsAPI } from '../apiServiceClasses/ingredients';
import { Ingredient } from '../types/MealPlanTypes';

export const ingredientsAPIHook = () => {
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<boolean>(false);

    const createIngredient = useCallback(async (formData: Omit<Ingredient, 'id'>): Promise<MealResponse | null> => {
        try {
            setLoading(true);
            setError(null);
            setSuccess(false);

            // Format form data for API request
            const apiRequestData: MealCreateRequest = {
                title: formData.name.trim(),
                type: formData.type,
                description: formData.description.trim(),
                // Convert arrays to JSON strings for backend storage
                qualifiers: JSON.stringify(formData.qualifiers.filter(ingredient => ingredient.trim())),
                instructions: JSON.stringify(formData.instructions.filter(instruction => instruction.trim())),
                last_assigned: null,
            };

            console.log('Sending POST request with data:', apiRequestData);

            const newMeal = await ingredientsAPI.createIngredient(apiRequestData);

            setSuccess(true);
            return newMeal;
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to create meal';
            setError(errorMessage);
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
