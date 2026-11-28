import userEvent from '@testing-library/user-event';
import React from 'react';
import { LineItemInterface, useLineItems } from '../../contexts/LineItemsContext';
import { mockAxiosInstance, render, screen, setViewportWidth, waitFor, within } from '../../utils/test-utils';
import InboxPage from '../InboxPage';

const mockDispatch = jest.fn();
jest.mock('../../contexts/LineItemsContext', () => ({
    useLineItems: jest.fn(),
    useLineItemsDispatch: () => mockDispatch,
}));
const mockUseLineItems = useLineItems as jest.MockedFunction<typeof useLineItems>;

const DAY = 24 * 60 * 60;
const dinner: LineItemInterface = {
    id: 'li_dinner', date: 1_700_000_000, amount: 64.5, source: 'stripe_api',
    description: 'NOPA SAN FRANCISCO', responsible_party: 'Nopa', payment_method: 'Credit Card',
};
const payback: LineItemInterface = {
    id: 'li_alex', date: dinner.date, amount: -32.25, source: 'venmo_api',
    description: 'dinner split', responsible_party: 'Alex', payment_method: 'Venmo',
};
const coffee: LineItemInterface = {
    id: 'li_coffee', date: dinner.date - 5 * DAY, amount: 5.5, source: 'stripe_api',
    description: 'BLUE BOTTLE', responsible_party: 'Blue Bottle', payment_method: 'Credit Card',
};

describe('InboxPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseLineItems.mockReturnValue({ lineItems: [dinner, payback, coffee], isPending: false, refetch: jest.fn() });
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/categories') return { data: { data: [{ id: 'cat_dining', name: 'Dining' }, { id: 'cat_rent', name: 'Rent' }] } };
            if (url === 'api/monthly_breakdown') return { data: {} };
            return { data: { data: [] } };
        });
        mockAxiosInstance.post.mockResolvedValue({ data: { id: 'evt_1', name: 'Dinner with Alex' } });
    });

    describe('on a wide screen', () => {
        beforeEach(() => setViewportWidth(1280));

        it('filing a charge with its linked payback creates one expense for both at the shared cost', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
            await userEvent.clear(screen.getByRole('textbox', { name: 'Name' }));
            await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Dinner with Alex');
            await userEvent.click(within(screen.getByRole('list', { name: 'Suggested links' })).getByRole('button', { name: 'Link' }));
            await userEvent.click(screen.getByRole('button', { name: 'File · $32.25' }));

            await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith({ type: 'remove_line_items', lineItemIds: ['li_dinner', 'li_alex'] }));
            expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', {
                name: 'Dinner with Alex', category: 'Dining', line_items: ['li_dinner', 'li_alex'], is_duplicate_transaction: false, tags: [],
            });
        });

        it('filing moves on to the next transaction that was not filed with it', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
            await userEvent.click(within(screen.getByRole('list', { name: 'Suggested links' })).getByRole('button', { name: 'Link' }));
            await userEvent.click(screen.getByRole('button', { name: 'File · $32.25' }));

            await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Blue Bottle' })).toBeInTheDocument());
        });

        it('a transaction cannot be filed until it has a category', async () => {
            render(<InboxPage />);

            const file = await screen.findByRole('button', { name: 'File · $64.50' });
            expect(file).toBeDisabled();
            await userEvent.click(await screen.findByRole('button', { name: 'Rent' }));
            expect(file).toBeEnabled();
        });
    });

    describe('on a phone', () => {
        beforeEach(() => setViewportWidth(390));

        it('the inbox opens as a list, and a transaction opens over it with a way back', async () => {
            render(<InboxPage />);

            expect(screen.getByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: /^Blue Bottle/ }));

            const sheet = screen.getByRole('dialog', { name: 'Blue Bottle' });
            expect(within(sheet).getByText('3 of 3')).toBeInTheDocument();
            await userEvent.click(within(sheet).getByRole('button', { name: 'Inbox' }));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('an empty inbox says everything is filed', () => {
        mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });
        render(<InboxPage />);

        expect(screen.getByRole('heading', { name: "You're all caught up" })).toBeInTheDocument();
    });
});
