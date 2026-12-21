import userEvent from '@testing-library/user-event';
import React from 'react';
import { toast } from 'sonner';
import { mockAxiosInstance, mockLineItem, render, screen, setViewportWidth, waitFor, within } from '../../utils/test-utils';
import { LineItemInterface, useUnfiledLineItems } from '../../hooks/useApi';
import InboxPage from '../InboxPage';

jest.mock('../../hooks/useApi', () => ({
    ...jest.requireActual('../../hooks/useApi'),
    useUnfiledLineItems: jest.fn(),
}));
const mockUseUnfiled = useUnfiledLineItems as jest.Mock;
jest.mock('sonner', () => ({ toast: { success: jest.fn(), custom: jest.fn(), dismiss: jest.fn(), error: jest.fn() } }));

const DAY = 24 * 60 * 60;
const dinner: LineItemInterface = {
    ...mockLineItem, id: 'li_dinner', date: 1_700_000_000, amount: 64.5, source: 'stripe_api',
    description: 'NOPA SAN FRANCISCO', responsible_party: 'Nopa', payment_method: 'Credit Card',
};
const payback: LineItemInterface = {
    ...mockLineItem, id: 'li_alex', date: dinner.date, amount: -32.25, source: 'venmo_api',
    description: 'dinner split', responsible_party: 'Alex', payment_method: 'Venmo',
};
// The Splitwise expense created by a split, once the inbox has refetched it
const split: LineItemInterface = {
    ...mockLineItem, id: 'li_split', date: dinner.date, amount: -32.25, source: 'splitwise_api',
    description: 'Nopa', responsible_party: 'Alex', payment_method: 'Splitwise',
};
const coffee: LineItemInterface = {
    ...mockLineItem, id: 'li_coffee', date: dinner.date - 5 * DAY, amount: 5.5, source: 'stripe_api',
    description: 'BLUE BOTTLE', responsible_party: 'Blue Bottle', payment_method: 'Credit Card',
};

describe('InboxPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseUnfiled.mockReturnValue({ data: [dinner, payback, coffee], isPending: false, refetch: jest.fn() });
        mockAxiosInstance.post.mockImplementation(async (url: string) => url === 'api/event-hints/evaluate'
            ? { data: { data: { suggestion: null } } }
            : { data: { data: { id: 'evt_1', name: 'Dinner with Alex', line_items: [dinner.id] } } });
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/categories') return { data: { data: [{ id: 'cat_dining', name: 'Dining' }, { id: 'cat_rent', name: 'Rent' }] } };
            if (url === 'api/monthly_breakdown') return { data: {} };
            if (url === 'api/tags') return { data: { data: [{ id: 'tag_1', name: 'friends' }] } };
            if (url === 'api/payment_methods') return { data: { data: [{ id: 'pm_card', name: 'Credit Card' }, { id: 'pm_venmo', name: 'Venmo' }] } };
            return { data: { data: [] } };
        });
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

            await waitFor(() => expect(toast.custom).toHaveBeenCalled());
            expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', {
                name: 'Dinner with Alex', category: 'Dining', line_items: ['li_dinner', 'li_alex'], excluded_line_items: [], tags: [],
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
        it('while a split is being set up, File steps aside so the full amount isn\'t filed by mistake', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Split on Splitwise' }));

            expect(screen.queryByRole('button', { name: /^File · / })).not.toBeInTheDocument();
            expect(screen.getByText('Finish the split above to file')).toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(screen.getByRole('button', { name: 'File · $64.50' })).toBeInTheDocument();
        });

        it('filing offers Undo, which takes the expense back out', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
            await userEvent.click(screen.getByRole('button', { name: 'File · $64.50' }));

            await waitFor(() => expect(toast.custom).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({ duration: expect.any(Number) })));
            const renderFiledToast = (toast.custom as jest.Mock).mock.calls[0][0];
            const { container } = render(renderFiledToast('filed-toast'));
            await userEvent.click(within(container).getByRole('button', { name: 'Undo' }));
            await waitFor(() => expect(toast.dismiss).toHaveBeenCalledWith('filed-toast'));
        });

        describe('splitting on Splitwise and filing in one step', () => {
            beforeEach(() => {
                mockUseUnfiled.mockReturnValue({ data: [dinner, coffee, split], isPending: false, refetch: jest.fn() });
                mockAxiosInstance.get.mockImplementation(async (url: string) => {
                    if (url === 'api/categories') return { data: { data: [{ id: 'cat_dining', name: 'Dining' }] } };
                    if (url === 'api/splitwise/current-user') return { data: { data: { id: 1 } } };
                    if (url === 'api/splitwise/friends') return { data: { data: [{ id: 4, first_name: 'Alex', last_name: '', name: 'Alex', email: null }] } };
                    return { data: { data: [] } };
                });
            });

            async function splitAndFile() {
                render(<InboxPage />);
                await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
                await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
                await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));
                await userEvent.click(screen.getByRole('button', { name: 'Add to Splitwise & file · $32.25' }));
            }

            it('offers no Undo, since undoing would leave friends charged in Splitwise', async () => {
                mockAxiosInstance.post.mockImplementation(async (url: string) => url === 'api/splitwise/expenses'
                    ? { data: { data: { id: 7, description: 'Nopa', line_item_id: 'li_split' } } }
                    : { data: { data: { id: 'evt_1', line_items: [dinner.id] } } });
                await splitAndFile();

                await waitFor(() => expect(toast.custom).toHaveBeenCalled());
                const { container } = render((toast.custom as jest.Mock).mock.calls[0][0]('split-toast'));
                expect(within(container).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
                expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', expect.objectContaining({ line_items: ['li_dinner', 'li_split'] }));
            });

            it('a failed file says the split was added and keeps it linked to file again', async () => {
                mockAxiosInstance.post.mockImplementation(async (url: string) => {
                    if (url === 'api/splitwise/expenses') return { data: { data: { id: 7, description: 'Nopa', line_item_id: 'li_split' } } };
                    if (url === 'api/events') throw new Error('Network Error');
                    return { data: { data: { suggestion: null } } };
                });
                await splitAndFile();

                await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Added to Splitwise and linked, but not filed', expect.objectContaining({ description: 'Network Error' })));
                expect(screen.getByRole('list', { name: 'Linked transactions' })).toHaveTextContent('Splitwise');
                expect(screen.getByRole('button', { name: 'File · $32.25' })).toBeEnabled();
            });
        });

        it('tags, a different date and an excluded transaction are filed with the expense', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
            await userEvent.click(within(screen.getByRole('list', { name: 'Suggested links' })).getByRole('button', { name: 'Link' }));
            await userEvent.click(screen.getByText('More options'));
            await userEvent.type(screen.getByPlaceholderText('Type a tag and press Enter to add'), 'trip{Enter}');
            await userEvent.type(screen.getByLabelText("Date (if not the transaction's)"), '2023-11-20');
            await userEvent.click(within(screen.getByRole('list', { name: 'Linked transactions' })).getAllByRole('checkbox')[1]);
            await userEvent.click(screen.getByRole('button', { name: 'File · $64.50' }));

            await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', {
                name: 'Nopa', category: 'Dining', line_items: ['li_dinner', 'li_alex'], date: '2023-11-20', excluded_line_items: ['li_alex'], tags: ['trip'],
            }));
        });

        it('linking transactions asks the rules about the group and offers what they suggest', async () => {
            mockAxiosInstance.post.mockImplementation(async (url: string) => url === 'api/event-hints/evaluate'
                ? { data: { data: { suggestion: { name: 'Dinner split', category: 'Rent', source: 'event_hint', matched_hint_name: 'Shared dinners', matched_hint_id: 'eh_1' } } } }
                : { data: { data: { id: 'evt_1', line_items: [dinner.id] } } });
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Dining' }));
            await userEvent.click(within(screen.getByRole('list', { name: 'Suggested links' })).getByRole('button', { name: 'Link' }));
            await userEvent.click(await screen.findByRole('button', { name: 'Use' }));

            expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/event-hints/evaluate', { line_item_ids: ['li_dinner', 'li_alex'] });
            expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Dinner split');
            expect(screen.getByRole('button', { name: 'Rent' })).toHaveAttribute('aria-pressed', 'true');
        });

        it('searching narrows the list, and the form follows the first match', async () => {
            render(<InboxPage />);

            await userEvent.type(screen.getByRole('searchbox', { name: 'Search the inbox' }), 'blue');

            expect(screen.getByText('1 of 3')).toBeInTheDocument();
            expect(screen.getByRole('heading', { level: 1, name: 'Blue Bottle' })).toBeInTheDocument();
        });

        it('a transaction opens its details without leaving the inbox', async () => {
            render(<InboxPage />);

            await userEvent.click(await screen.findByRole('button', { name: 'Transaction details' }));
            expect(screen.getByRole('dialog', { name: 'Transaction details' })).toHaveTextContent('NOPA SAN FRANCISCO');
        });

        it('a cash transaction can be added from the inbox', async () => {
            render(<InboxPage />);

            await userEvent.click(screen.getByRole('button', { name: 'Add a cash transaction' }));

            expect(await screen.findByRole('dialog')).toHaveTextContent('Manual Transaction');
        });

        it('a failed load says so and retries', async () => {
            const refetch = jest.fn();
            mockUseUnfiled.mockReturnValue({ data: [dinner], isPending: false, error: new Error('down'), refetch });
            render(<InboxPage />);

            await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }));

            expect(refetch).toHaveBeenCalled();
        });
    });

    describe('on a phone', () => {
        beforeEach(() => setViewportWidth(390));

        it('Spending dates include the whole last UTC day and can be cleared in one tap', async () => {
            window.history.replaceState({}, '', '/inbox?from=2023-11-10&to=2023-11-14');
            try {
                mockUseUnfiled.mockReturnValue({ data: [
                    { ...dinner, date: Date.parse('2023-11-14T23:59:59Z') / 1000 },
                    { ...payback, date: Date.parse('2023-11-15T00:00:00Z') / 1000 },
                    coffee,
                ] });
                render(<InboxPage />);

                expect(screen.getByText('1 of 3')).toBeInTheDocument();
                expect(screen.getByRole('button', { name: /^Nopa/ })).toBeVisible();
                await userEvent.click(screen.getByRole('button', { name: /Clear dates/ }));
                expect(screen.getByText('3 to file')).toBeVisible();
                expect(window.location.search).toBe('');
            } finally {
                window.history.replaceState({}, '', '/');
            }
        });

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

        it('keeps the filing name while showing transaction notes and Splitwise actions in place', async () => {
            const manual = { ...dinner, is_manual: true, notes: 'Reimbursed by work' };
            mockUseUnfiled.mockReturnValue({ data: [manual], isPending: false, refetch: jest.fn() });
            render(<InboxPage />);

            await userEvent.click(screen.getByRole('button', { name: /^Nopa/ }));
            const sheet = screen.getByRole('dialog', { name: 'Nopa' });
            await userEvent.clear(within(sheet).getByRole('textbox', { name: 'Name' }));
            await userEvent.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'Work dinner');
            expect(within(sheet).getByRole('button', { name: 'Split on Splitwise' })).toHaveAttribute('aria-expanded', 'false');
            expect(within(sheet).getByRole('button', { name: 'Link a transaction' })).toHaveAttribute('aria-expanded', 'false');
            expect(within(sheet).queryByLabelText('Splitwise description')).not.toBeInTheDocument();
            await userEvent.click(within(sheet).getByRole('button', { name: 'Split on Splitwise' }));
            expect(within(sheet).getByRole('button', { name: 'Split on Splitwise' })).toHaveAttribute('aria-expanded', 'true');
            expect(within(sheet).getByLabelText('Splitwise description')).toBeInTheDocument();

            await userEvent.click(within(sheet).getByRole('button', { name: 'Details' }));
            expect(screen.getByText('Reimbursed by work')).toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Filing' }));
            expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Work dinner');
        });
    });

    it('an empty inbox says everything is filed', () => {
        mockUseUnfiled.mockReturnValue({ data: [], isPending: false });
        render(<InboxPage />);

        expect(screen.getByRole('heading', { name: "You're all caught up" })).toBeInTheDocument();
    });
});
