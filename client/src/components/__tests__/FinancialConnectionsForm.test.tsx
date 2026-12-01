import { FinancialConnectionsSession } from '@stripe/stripe-js/types/api';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { mockAxiosInstance, render, screen, waitFor } from '../../utils/test-utils';
import FinancialConnectionsForm from '../FinancialConnectionsForm';

jest.mock('sonner', () => ({
    toast: { success: jest.fn(), error: jest.fn() },
}));

const mockCollectFinancialConnectionsAccounts = jest.fn();
const mockStripe = { collectFinancialConnectionsAccounts: mockCollectFinancialConnectionsAccounts };

jest.mock('@stripe/react-stripe-js', () => ({
    useStripe: jest.fn(() => mockStripe),
}));

const account = (id: string, institution_name: string, display_name: string) => ({
    id, institution_name, display_name,
} as FinancialConnectionsSession.Account);

describe('FinancialConnectionsForm', () => {
    const { toast } = jest.requireMock('sonner');
    const onFinished = jest.fn();
    const checking = account('fca_checking', 'Test Bank', 'Checking');
    const card = account('fca_card', 'Test Credit Union', 'Credit Card');

    const stripeReturns = (accounts: FinancialConnectionsSession.Account[]) =>
        mockCollectFinancialConnectionsAccounts.mockResolvedValue({ financialConnectionsSession: { accounts } });
    const serverLinks = (linked_account_ids: string[], failed_account_ids: string[] = []) =>
        mockAxiosInstance.post.mockResolvedValue({ data: { data: { linked_account_ids, failed_account_ids } } });

    const connect = async () => {
        render(<FinancialConnectionsForm fcsess_secret="fcsess_secret" onFinished={onFinished} />);
        await userEvent.click(screen.getByRole('button', { name: 'Connect your bank' }));
        await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    };

    beforeEach(() => {
        jest.clearAllMocks();
        const { useStripe } = jest.requireMock('@stripe/react-stripe-js');
        useStripe.mockReturnValue(mockStripe);
        stripeReturns([checking, card]);
        serverLinks(['fca_checking', 'fca_card']);
    });

    it('button is disabled until Stripe loads', () => {
        const { useStripe } = jest.requireMock('@stripe/react-stripe-js');
        useStripe.mockReturnValue(null);

        render(<FinancialConnectionsForm fcsess_secret="fcsess_secret" onFinished={onFinished} />);

        expect(screen.getByRole('button', { name: 'Connect your bank' })).toBeDisabled();
    });

    it('button shows a spinner while Stripe is collecting accounts', async () => {
        let respond!: () => void;
        mockCollectFinancialConnectionsAccounts.mockReturnValue(new Promise(resolve => {
            respond = () => resolve({ financialConnectionsSession: { accounts: [checking] } });
        }));
        serverLinks(['fca_checking']);
        render(<FinancialConnectionsForm fcsess_secret="fcsess_secret" onFinished={onFinished} />);

        await userEvent.click(screen.getByRole('button', { name: 'Connect your bank' }));

        expect(screen.getByRole('button')).toBeDisabled();
        expect(document.querySelector('.animate-spin')).toBeInTheDocument();
        respond();
        await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    });

    it('linked accounts are subscribed by ID and named in one success toast', async () => {
        await connect();

        expect(mockCollectFinancialConnectionsAccounts).toHaveBeenCalledWith({ clientSecret: 'fcsess_secret' });
        expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/create_accounts', { account_ids: ['fca_checking', 'fca_card'] });
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith('Accounts linked', {
            description: 'Transactions will sync for Test Bank Checking, Test Credit Union Credit Card',
            duration: 3500,
        });
        expect(toast.error).not.toHaveBeenCalled();
    });

    it('accounts the server could not subscribe to are named in an error toast', async () => {
        serverLinks(['fca_checking'], ['fca_card']);

        await connect();

        expect(toast.success).toHaveBeenCalledWith('Accounts linked', {
            description: 'Transactions will sync for Test Bank Checking',
            duration: 3500,
        });
        expect(toast.error).toHaveBeenCalledWith('Error', {
            description: 'Could not subscribe to Test Credit Union Credit Card. Connect it again to retry.',
            duration: 3500,
        });
    });

    it('stripe error is shown and nothing is sent to the server', async () => {
        mockCollectFinancialConnectionsAccounts.mockResolvedValue({ error: { message: 'Connection failed' } });

        await connect();

        expect(toast.error).toHaveBeenCalledWith('Error', { description: 'Connection failed', duration: 3500 });
        expect(mockAxiosInstance.post).not.toHaveBeenCalled();
    });

    it('closing Stripe without choosing an account tells the user nothing was linked', async () => {
        stripeReturns([]);

        await connect();

        expect(toast.error).toHaveBeenCalledWith('Error', { description: 'No accounts were linked', duration: 3500 });
        expect(mockAxiosInstance.post).not.toHaveBeenCalled();
    });

    it('server error is shown and the form still finishes', async () => {
        mockAxiosInstance.post.mockRejectedValue(new Error('Network Error'));

        await connect();

        expect(toast.error).toHaveBeenCalledWith('Error', { description: 'Network Error', duration: 3500 });
        expect(toast.success).not.toHaveBeenCalled();
    });
});
