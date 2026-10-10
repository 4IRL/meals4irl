import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import CreateUserModal from '@/components/Utils/CreateUserModal';
import { usersAPI } from '@/api/usersAPI';
import { getCloseButton } from '@/test-utils/modalQueries';

vi.mock('@/api/usersAPI', () => ({
    usersAPI: { getUsers: vi.fn(), createUser: vi.fn() },
}));

const getUsers = vi.mocked(usersAPI.getUsers);
const createUser = vi.mocked(usersAPI.createUser);

let setShowCreateUserModal: Mock<(show: boolean) => void>;

function renderModal() {
    return render(<CreateUserModal setShowCreateUserModal={setShowCreateUserModal} />);
}

beforeEach(() => {
    vi.clearAllMocks();
    setShowCreateUserModal = vi.fn();
    // The modal logs on both the happy and error paths; keep suite output readable.
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CreateUserModal submit spinner', () => {
    // Regression: setLoading(false) used to sit inside the try, so a rejected
    // request left the button disabled and spinning with no way back short of a reload.
    it('re-enables the submit button after the create request fails', async () => {
        getUsers.mockRejectedValue(new Error('Network request failed'));

        renderModal();
        const submitButton = screen.getByRole('button', { name: 'Add User' });
        await userEvent.click(submitButton);

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        // The failure leaves the modal open so the user can retry.
        expect(setShowCreateUserModal).not.toHaveBeenCalled();
    });

    it('disables the button and shows the spinner while the request is in flight', async () => {
        let rejectGetUsers: (reason: Error) => void = () => undefined;
        getUsers.mockReturnValue(new Promise((_resolve, reject) => { rejectGetUsers = reject; }));

        renderModal();
        const submitButton = screen.getByRole('button', { name: 'Add User' });
        await userEvent.click(submitButton);

        expect(submitButton).toBeDisabled();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();

        rejectGetUsers(new Error('Network request failed'));

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

describe('CreateUserModal dismiss controls', () => {
    // Regression: Cancel and the header X carried no type attribute, so inside
    // the <form> they defaulted to type="submit" and creating a user by
    // clicking Cancel was possible.
    it('closes without creating a user when Cancel is clicked', async () => {
        renderModal();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(getUsers).not.toHaveBeenCalled();
        expect(createUser).not.toHaveBeenCalled();
        expect(setShowCreateUserModal).toHaveBeenCalledWith(false);
    });

    it('closes without creating a user when the header close button is clicked', async () => {
        renderModal();

        await userEvent.click(getCloseButton());

        expect(getUsers).not.toHaveBeenCalled();
        expect(createUser).not.toHaveBeenCalled();
        expect(setShowCreateUserModal).toHaveBeenCalledWith(false);
    });
});
