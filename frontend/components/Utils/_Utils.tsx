import { useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { RecipeKind, User } from '@/types/MealPlanTypes';
import { recipeKindsAPI } from '@/api/recipeKindsAPI';
import { usersAPI } from '@/api/usersAPI';

import CreateRecipeKindModal from "./CreateRecipeKindModal";
import CreateUserModal from "./CreateUserModal";
import NamedRowList from "./NamedRowList";
import RoomManager from "./RoomManager";
import StoreManager from "./StoreManager";
import SwipeStyleSetting from "./SwipeStyleSetting";

interface UtilsProps {
    fetchUsers: () => void;
    fetchRecipeKinds: () => void;
    users: User[];
    recipeKinds: RecipeKind[];
};

const Utils = ({fetchUsers, fetchRecipeKinds, users, recipeKinds}: UtilsProps) => {
    // Creation modals
    const [showCreateUserModal, setShowCreateUserModal] = useState<boolean>(false);
    const [showCreateRecipeKindModal, setShowCreateRecipeKindModal] = useState<boolean>(false);

    const closeAllPanels = (): void => {
        setShowCreateUserModal(false);
        setShowCreateRecipeKindModal(false);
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
        fetchUsers();
        fetchRecipeKinds();
    }, [fetchUsers, fetchRecipeKinds]);

    return (
        <div id="utilsContainer" className="flex flex-col h-full w-full sm:p-6 bg-gray-900 text-white">
            <div className="h-full flex flex-col overflow-y-auto">
                <SwipeStyleSetting />

                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold">Users</h2>
                    <button className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowCreateUserModal(true)}
                        >
                        <Plus size={18} className="mr-2" />
                        Add User
                    </button>
                </div>

                <NamedRowList
                    rows={users}
                    noun="user"
                    keepLast
                    onSave={async (id, changes) => {
                        await usersAPI.updateUser(id, changes);
                        fetchUsers();
                    }}
                    onDelete={async id => {
                        await usersAPI.deleteUser(id);
                        fetchUsers();
                    }}
                />

                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold">Meal Kinds</h2>
                    <button className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowCreateRecipeKindModal(true)}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Kind
                    </button>
                </div>

                <NamedRowList
                    rows={recipeKinds}
                    noun="meal kind"
                    onSave={async (id, changes) => {
                        await recipeKindsAPI.updateRecipeKind(id, changes);
                        fetchRecipeKinds();
                    }}
                    onDelete={async id => {
                        await recipeKindsAPI.deleteRecipeKind(id);
                        fetchRecipeKinds();
                    }}
                />

                {/* Rooms (pantry storage locations) */}
                <RoomManager />

                {/* Stores (shops products are bought from) */}
                <StoreManager />
            </div>

            {/* Create Recipe Kind Modal */}
            {showCreateRecipeKindModal && (
                <CreateRecipeKindModal
                    setShowCreateRecipeKindModal={setShowCreateRecipeKindModal}
                />
            )}
            {/* Create Recipe Kind Modal */}
            {showCreateUserModal && (
                <CreateUserModal
                    setShowCreateUserModal={setShowCreateUserModal}
                />
            )}
        </div>
    )
}

export default Utils;