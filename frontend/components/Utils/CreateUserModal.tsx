import { ChangeEvent, useState } from 'react';
import { X } from 'lucide-react';

import { User, UserCreate } from '@/types/MealPlanTypes';
import SubmitButton from '@/components/shared/SubmitButton';
import { usersAPI } from '@/api/usersAPI';

type CreateUserModalProps = {
    setShowCreateUserModal: (show: boolean) => void;
};

const CreateUserModal = ({setShowCreateUserModal}: CreateUserModalProps) => {
    const userFormDataClean: UserCreate = {
        name: ''
    }
    const [userFormData, setUserFormData] = useState<UserCreate>(userFormDataClean);
    const [loading, setLoading] = useState<boolean>(false);

    const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
        setUserFormData((prevFormData) => ({
            ...prevFormData,
            'name': e.target.value,
        }));
    }

    // If user with the same name exists already, prevent CreateRecipe operation
    const getUserID = async (userFormData: UserCreate): Promise<number> => {
        const userName: string = userFormData.name;

        const users: User[] = await usersAPI.getUsers();
        const foundUser = users.find(user => {
            return user.name === userName;
        });

        return foundUser ? foundUser.id : 0;
    }

    const handleCancel = () => {
        setShowCreateUserModal(false);
        setLoading(false);
        setUserFormData(userFormDataClean);
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);

        try {
            // Check if submitted recipe exists in DB
            const recipeID: number = await getUserID(userFormData);
            console.log(recipeID)
            
            if (!recipeID) {
                console.log("New user!")
                const newUser: User = await usersAPI.createUser(userFormData);
                console.log(newUser)
            }

            setShowCreateUserModal(false);
        } catch (error) {
            console.error('Error handling recipe item:', error);
        } finally {
            // In finally, not the try: a failed request must not leave the button spinning.
            setLoading(false);
        }
    };
    return (
        <div className="fixed inset-0 p-4 bg-black/75 flex items-center justify-center z-20">
            <form
                className="bg-gray-800 rounded-lg p-4 sm:p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto"
                onSubmit={handleSubmit}
            >

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">Add New User</h3>
                    <button
                        type="button"
                        aria-label="Close"
                        className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700"
                        onClick={handleCancel}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="mb-4">
                    <label
                        htmlFor='name'
                        className="block text-sm font-medium mb-1">
                        New User's Name
                    </label>
                    <input
                        type="text"
                        name='name'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        onChange={handleInputChange}
                    />
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button
                        type="button"
                        className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors"
                        onClick={handleCancel}
                    >
                        Cancel
                    </button>
                    <SubmitButton loading={loading}>
                        Add User
                    </SubmitButton>
                </div>
            </form>
        </div>
    )
}

export default CreateUserModal;