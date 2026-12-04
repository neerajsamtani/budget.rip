import userEvent from '@testing-library/user-event';
import React from 'react';
import { EventInterface } from '../../components/Event';
import { useLineItems } from '../../contexts/LineItemsContext';
import { mockAxiosInstance, render, screen, waitFor, within } from '../../utils/test-utils';
import SpendingPage from '../SpendingPage';

jest.mock('../../contexts/LineItemsContext', () => ({ useLineItems: jest.fn() }));
// Recharts doesn't render in jsdom; YearCharts has its own tests
jest.mock('../../components/charts/YearCharts', () => ({
    __esModule: true,
    default: ({ year, categories }: { year: string; categories: string[] }) => <div data-testid="year-charts">{year}: {categories.join(', ')}</div>,
}));
const mockUseLineItems = useLineItems as jest.MockedFunction<typeof useLineItems>;

const march = (day: number) => Date.UTC(2024, 2, day) / 1000;
const events: EventInterface[] = [
    { id: 'e_rent', name: 'Rent', category: 'Rent', amount: 2000, date: march(1), line_items: [] },
    { id: 'e_dinner', name: 'Dinner', category: 'Dining', amount: 60, date: march(9), line_items: [], tags: ['friends'] },
    { id: 'e_coffee', name: 'Coffee', category: 'Dining', amount: 5, date: march(12), line_items: [] },
    { id: 'e_pay', name: 'Paycheck', category: 'Income', amount: -4000, date: march(15), line_items: [] },
];

function renderAt(url: string) {
    window.history.pushState({}, '', url);
    return render(<SpendingPage />);
}

describe('SpendingPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/events') return { data: { data: events } };
            if (url === 'api/categories') return { data: { data: ['Dining', 'Income', 'Rent'].map(name => ({ id: name, name })) } };
            if (url === 'api/monthly_breakdown') return { data: {
                Dining: [{ date: '1-2024', amount: 80 }, { date: '2-2024', amount: 120 }],
                Rent: [{ date: '1-2024', amount: 2000 }, { date: '2-2024', amount: 2000 }],
            } };
            return { data: { data: [] } };
        });
    });

    it('the month total counts spending categories, with money in and what was saved alongside', async () => {
        renderAt('/?month=2024-03');

        const summary = await screen.findByRole('region', { name: 'Summary' });
        await waitFor(() => expect(summary).toHaveTextContent('Spent in March$2,065.00'));
        expect(summary).toHaveTextContent('$35.00 less than an average month ($2,100.00, Jan–Feb)');
        expect(summary).toHaveTextContent('Money in +$4,000.00');
        expect(summary).toHaveTextContent('Saved $1,935.00');
    });

    it('spending more than came in says so in words, not with a sign that could be misread', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/events') return { data: { data: events.filter(event => event.category !== 'Income') } };
            return { data: { data: [] } };
        });
        renderAt('/?month=2024-03');

        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Spent $2,065.00 more than came in'));
    });

    it('a single month of history gives an average but no verdict', async () => {
        renderAt('/?month=2024-02');

        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('An average month is $2,080.00 (Jan)'));
        expect(screen.getByRole('region', { name: 'Summary' })).not.toHaveTextContent('than an average month');
    });

    it('the stepper moves to the previous period and asks for its expenses', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));

        expect(screen.getByText('February 2024')).toBeInTheDocument();
        expect(window.location.search).toBe('?month=2024-02');
        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenCalledWith('api/events', {
            params: { start_time: Date.UTC(2024, 1, 1) / 1000, end_time: Date.UTC(2024, 2, 1) / 1000 - 1 },
        }));
    });

    it('the year view totals the year and shows the charts for the counted categories', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(screen.getByRole('radio', { name: 'Year' }));

        expect(window.location.search).toBe('?year=2024');
        expect(await screen.findByTestId('year-charts')).toHaveTextContent('2024: Dining, Rent');
        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Spent in 2024$2,065.00');
        // Divided by the months with data (Jan–Feb in the breakdown), not the calendar months elapsed
        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('$1,032.50 a month (Jan–Feb)');
    });

    it('excluding rent takes it out of the totals and the charts', async () => {
        renderAt('/?year=2024');

        await userEvent.click(await screen.findByRole('button', { name: 'Exclude rent' }));

        expect(screen.getByRole('button', { name: 'Rent excluded ✕' })).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Spent in 2024, excluding rent$65.00'));
        expect(screen.getByTestId('year-charts')).toHaveTextContent('2024: Dining');
    });

    it('filtering by tag keeps only expenses with that tag', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
        await userEvent.type(screen.getByRole('searchbox', { name: 'Tag' }), 'friend');

        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Spent in March$60.00');
    });

    it('expenses listed by date link to their page, keeping the period for the way back', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(await screen.findByRole('radio', { name: 'By date' }));

        const links = within(screen.getByRole('region', { name: 'Expenses' })).getAllByRole('link');
        expect(links.map(link => link.getAttribute('href'))).toEqual(['/events/e_coffee?month=2024-03', '/events/e_dinner?month=2024-03', '/events/e_rent?month=2024-03']);
    });

    it('expanded categories list expenses newest first, and sorting by amount puts the largest first in every category', async () => {
        const respond = mockAxiosInstance.get.getMockImplementation()!;
        mockAxiosInstance.get.mockImplementation(async (url: string) => url === 'api/events'
            ? { data: { data: [...events, { id: 'e_deposit', name: 'Deposit', category: 'Rent', amount: 500, date: march(20), line_items: [] }] } }
            : respond(url));
        renderAt('/?month=2024-03');
        const expenses = await screen.findByRole('region', { name: 'Expenses' });
        const ids = () => within(expenses).getAllByRole('link').map(link => link.getAttribute('href')?.split(/[/?]/)[2]);

        await userEvent.click(await within(expenses).findByRole('button', { name: /^Rent/ }));
        await userEvent.click(within(expenses).getByRole('button', { name: /^Dining/ }));
        expect(ids()).toEqual(['e_deposit', 'e_rent', 'e_coffee', 'e_dinner']);

        await userEvent.click(within(screen.getByRole('group', { name: 'Sort Dining' })).getByRole('button', { name: 'Amount' }));

        expect(ids()).toEqual(['e_rent', 'e_deposit', 'e_dinner', 'e_coffee']);
        expect(within(screen.getByRole('group', { name: 'Sort Rent' })).getByRole('button', { name: 'Amount' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('unfiled transactions from the period are flagged, and the comparison waits for them', async () => {
        mockUseLineItems.mockReturnValue({
            lineItems: [{ id: 'li_1', date: march(20), amount: 10, description: 'x', responsible_party: '', payment_method: 'Card' }],
            isPending: false,
        });
        renderAt('/?month=2024-03');

        expect(await screen.findByRole('link', { name: /1 unfiled from March · totals incomplete/ })).toHaveAttribute('href', '/inbox');
        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('An average month is $2,100.00 (Jan–Feb)'));
    });
});
