import { useEffect, useState } from "react";
import { Edit, Plus, X } from "lucide-react";

import { RecipeKind, User } from '@/types/MealPlanTypes';

import CreateRecipeKindModal from "./CreateRecipeKindModal";
import ColorPicker from "@/components/shared/ColorPicker";
import CreateUserModal from "./CreateUserModal";
import RoomManager from "./RoomManager";
import StoreManager from "./StoreManager";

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
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold">Users</h2>
                    <button className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowCreateUserModal(true)}
                        >
                        <Plus size={18} className="mr-2" />
                        Add User
                    </button>
                </div>

                <div className="bg-gray-800 rounded-lg p-4 mb-4">
                    <div>
                        <div className="flex justify-between gap-4 font-medium text-gray-300 pb-2 border-b border-gray-700">
                            <div>Name</div>
                            <div className="text-right">Actions</div>
                        </div>

                        {users.map(user => (
                            <div key={user.id} className="flex items-center gap-2 py-2 border-b border-gray-700 last:border-b-0">
                                <div className="flex-1 min-w-0 break-words font-medium">{user.name}</div>
                                <div className="flex justify-end gap-2">
                                    <button className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                        <Edit size={16} />
                                    </button>
                                    <button className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors">
                                        <X size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold">Meal Kinds</h2>
                    <button className="bg-indigo-600 text-white px-4 py-2 min-h-12 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowCreateRecipeKindModal(true)}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Kind
                    </button>
                </div>

                <div className="bg-gray-800 rounded-lg p-4 mb-4">
                    <div>
                        <div className="flex justify-between gap-4 font-medium text-gray-300 pb-2 border-b border-gray-700">
                            <div>Name</div>
                            <div className="text-right">Actions</div>
                        </div>

                        {recipeKinds.map(kind => (
                            <div key={kind.id} className="flex items-center gap-2 py-2 border-b border-gray-700 last:border-b-0">
                                <div className="flex-1 min-w-0 break-words font-medium">{kind.name}</div>
                                <ColorPicker
                                    pickerOn={false}
                                    color={kind.color}
                                />
                                <div className="flex justify-end gap-2">
                                    <button className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                        <Edit size={16} />
                                    </button>
                                    <button className="min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors">
                                        <X size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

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