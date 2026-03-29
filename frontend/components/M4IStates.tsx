import { useState } from "react";

import { RecipeKind, User } from "../types/MealPlanTypes";

export const [activeTab, setActiveTab] = useState<string>('meals');

export const [users, setUsers] = useState<User[]>([]);
export const [recipeKinds, setRecipeKinds] = useState<RecipeKind[]>([]);

export const [loading, setLoading] = useState(true);
export const [error, setError] = useState<string | null>(null);