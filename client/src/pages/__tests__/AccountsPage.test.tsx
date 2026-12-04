import userEvent from '@testing-library/user-event';
import React from 'react';
import { render, screen } from '../../utils/test-utils';
import AccountsPage from '../AccountsPage';

jest.mock('../ConnectedAccountsPage', () => ({ __esModule: true, default: () => <div>Connected accounts</div> }));
jest.mock('../../components/TransactionsLedger', () => ({ __esModule: true, default: () => <div>Ledger</div> }));

describe('AccountsPage', () => {
    it('shows accounts first and the transactions ledger when chosen, remembering the choice in the URL', async () => {
        window.history.pushState({}, '', '/accounts');
        render(<AccountsPage stripePromise={Promise.resolve(null)} />);

        expect(screen.getByText('Connected accounts')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('radio', { name: 'Transactions' }));

        expect(screen.getByText('Ledger')).toBeInTheDocument();
        expect(window.location.search).toBe('?view=transactions');
    });
});
