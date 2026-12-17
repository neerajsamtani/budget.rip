import userEvent from '@testing-library/user-event';
import React from 'react';
import { mockAxiosInstance, render, screen, waitFor } from '../../utils/test-utils';
// After test-utils, which mocks the axios instance useApi imports
import { LINE_ITEM_PAGE_SIZE } from '../../hooks/useApi';
import TransactionsLedger from '../TransactionsLedger';

const lineItems = [
    { id: 'li_rent', date: Date.UTC(2024, 2, 1) / 1000, amount: 2000, source: 'stripe_api', description: 'SANDBOX APTS', responsible_party: 'Sandbox Apartments', payment_method: 'Checking', event_id: 'e_rent' },
    { id: 'li_pizza', date: Date.UTC(2024, 2, 9) / 1000, amount: 18.5, source: 'venmo_api', description: 'pizza night', responsible_party: 'Priya', payment_method: 'Venmo' },
];

describe('TransactionsLedger', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.history.replaceState({}, '', '/accounts?view=transactions');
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

    it('search waits for typing to pause, then the server narrows the list', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
            if (url !== 'api/line_items') return { data: { data: [] } };
            const search = config?.params?.search;
            return { data: { data: search ? lineItems.filter(lineItem => String(lineItem.amount).includes(search)) : lineItems } };
        });
        render(<TransactionsLedger />);

        await userEvent.type(await screen.findByRole('searchbox', { name: 'Search' }), '2000');

        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenCalledWith('api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE, search: '2000' } }));
        await waitFor(() => expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([expect.stringContaining('Sandbox Apartments')]));
        const searches = mockAxiosInstance.get.mock.calls.filter(([url, config]) => url === 'api/line_items' && config?.params?.search);
        expect(searches).toEqual([['api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE, search: '2000' } }]]);
    });

    it('matches loaded rows immediately and keeps ledger filters in the detail return link', async () => {
        render(<TransactionsLedger />);
        const search = await screen.findByRole('searchbox', { name: 'Search' });
        await userEvent.type(search, 'pizza');

        expect(screen.getByRole('link', { name: /pizza night/ })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Sandbox Apartments/ })).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: /pizza night/ })).toHaveAttribute(
            'href',
            '/line_items/li_pizza?returnTo=%2Faccounts%3Fview%3Dtransactions%26q%3Dpizza'
        );
    });

    it('dates are sent to the server', async () => {
        render(<TransactionsLedger />);

        await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
        await userEvent.type(screen.getByLabelText('From'), '2024-03-05');

        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenLastCalledWith('api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE, start_date: '2024-03-05' } }));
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

        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenLastCalledWith('api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE, payment_method: 'Venmo' } }));
    });

    it('a page at a time is shown, with more on request', async () => {
        const page = (start: number, count: number) => Array.from({ length: count }, (_, i) => ({ ...lineItems[1], id: `li_${start + i}`, description: `purchase ${start + i}` }));
        mockAxiosInstance.get.mockImplementation(async (url: string, config?: { params?: Record<string, number> }) => {
            if (url !== 'api/line_items') return { data: { data: [] } };
            return { data: { data: config?.params?.offset ? page(LINE_ITEM_PAGE_SIZE, 2) : page(0, LINE_ITEM_PAGE_SIZE) } };
        });
        render(<TransactionsLedger />);

        await screen.findByRole('link', { name: /purchase 0\b/ });
        expect(screen.getAllByRole('link')).toHaveLength(LINE_ITEM_PAGE_SIZE);
        await userEvent.click(screen.getByRole('button', { name: 'Show more' }));

        await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(LINE_ITEM_PAGE_SIZE + 2));
        expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
    });
});
