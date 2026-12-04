import userEvent from '@testing-library/user-event';
import React from 'react';
import { mockAxiosInstance, render, screen, within } from '../../utils/test-utils';
import TransactionsLedger from '../TransactionsLedger';

const lineItems = [
    { id: 'li_rent', date: Date.UTC(2024, 2, 1) / 1000, amount: 2000, source: 'stripe_api', description: 'SANDBOX APTS', responsible_party: 'Sandbox Apartments', payment_method: 'Checking', event_id: 'e_rent' },
    { id: 'li_pizza', date: Date.UTC(2024, 2, 9) / 1000, amount: 18.5, source: 'venmo_api', description: 'pizza night', responsible_party: 'Priya', payment_method: 'Venmo' },
];

describe('TransactionsLedger', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/line_items') return { data: { data: lineItems } };
            return { data: { data: [] } };
        });
    });

    it('every transaction is listed by day, unfiled ones marked, each opening its details', async () => {
        render(<TransactionsLedger />);

        const pizza = await screen.findByRole('link', { name: /pizza night/ });
        expect(pizza).toHaveTextContent('pizza nightUnfiled · Venmo · Priya$18.50');
        expect(pizza).toHaveAttribute('href', '/line_items/li_pizza?returnTo=%2Faccounts%3Fview%3Dtransactions');
        expect(screen.getByRole('link', { name: /Sandbox Apartments/ })).not.toHaveTextContent('Unfiled');
        expect(screen.getByRole('region', { name: 'Sat, Mar 9, 2024' })).toContainElement(pizza);
    });

    it('search and dates narrow the list', async () => {
        render(<TransactionsLedger />);

        await userEvent.type(await screen.findByRole('searchbox', { name: 'Search' }), '2000');
        expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([expect.stringContaining('Sandbox Apartments')]);

        await userEvent.clear(screen.getByRole('searchbox', { name: 'Search' }));
        await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
        await userEvent.type(screen.getByLabelText('From'), '2024-03-05');
        expect(within(screen.getByRole('region', { name: 'Sat, Mar 9, 2024' })).getByRole('link')).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Fri, Mar 1, 2024' })).not.toBeInTheDocument();
    });

    it('choosing a payment method asks the server for just those transactions', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/payment_methods') return { data: { data: [{ id: 'pm_venmo', name: 'Venmo', type: 'venmo', is_active: true }] } };
            if (url === 'api/line_items') return { data: { data: lineItems } };
            return { data: { data: [] } };
        });
        render(<TransactionsLedger />);

        await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
        await userEvent.click(await screen.findByRole('combobox'));
        await userEvent.click(await screen.findByRole('option', { name: 'Venmo' }));

        expect(mockAxiosInstance.get).toHaveBeenLastCalledWith('api/line_items', { params: { payment_method: 'Venmo' } });
    });
});
