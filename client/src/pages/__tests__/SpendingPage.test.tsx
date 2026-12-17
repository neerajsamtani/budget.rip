import userEvent from '@testing-library/user-event';
import React from 'react';
import type { EventInterface } from "@/hooks/useApi";
import { act, mockAxiosInstance, mockEvent, render, screen, waitFor, within } from '../../utils/test-utils';
import SpendingPage from '../SpendingPage';

// Recharts doesn't render in jsdom; YearCharts has its own tests
jest.mock('../../components/charts/YearCharts', () => ({
    __esModule: true,
    default: ({ year, categories }: { year: string; categories: string[] }) => <div data-testid="year-charts">{year}: {categories.join(', ')}</div>,
}));

const march = (day: number) => Date.UTC(2024, 2, day) / 1000;
const events: EventInterface[] = [
    { ...mockEvent, id: 'e_rent', name: 'Rent', category: 'Rent', amount: 2000, date: march(1), line_items: [] },
    { ...mockEvent, id: 'e_dinner', name: 'Dinner', category: 'Dining', amount: 60, date: march(9), line_items: [], tags: ['friends'] },
    { ...mockEvent, id: 'e_coffee', name: 'Coffee', category: 'Dining', amount: 5, date: march(12), line_items: [] },
    { ...mockEvent, id: 'e_pay', name: 'Paycheck', category: 'Income', amount: -4000, date: march(15), line_items: [] },
];

function renderAt(url: string) {
    window.history.pushState({}, '', url);
    return render(<SpendingPage />);
}

describe('SpendingPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/events') return { data: { data: events } };
            if (url === 'api/categories') return { data: { data: ['Dining', 'Income', 'Rent'].map(name => ({ id: name, name })) } };
            if (url === 'api/monthly_breakdown') return { data: { data: {
                Dining: [{ date: '1-2024', amount: 80 }, { date: '2-2024', amount: 120 }],
                Rent: [{ date: '1-2024', amount: 2000 }, { date: '2-2024', amount: 2000 }],
            } } };
            return { data: { data: [] } };
        });
    });

    it('the month total counts spending categories, with money in and what was saved alongside', async () => {
        renderAt('/?month=2024-03');

        const summary = await screen.findByRole('region', { name: 'Summary' });
        await waitFor(() => expect(summary).toHaveTextContent('Filed spending in March$2,065.00'));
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
        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenCalledWith('api/events', expect.objectContaining({
            params: { start_time: Date.UTC(2024, 1, 1) / 1000, end_time: Date.UTC(2024, 2, 1) / 1000 - 1 },
        })));
    });

    it('prefetches the exact previous calendar month and year', async () => {
        renderAt('/?month=2024-03');

        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenCalledWith('api/events', expect.objectContaining({
            params: { start_time: Date.UTC(2024, 1, 1) / 1000, end_time: Date.UTC(2024, 2, 1) / 1000 - 1 },
        })));

        await userEvent.click(screen.getByRole('radio', { name: 'Year' }));
        await waitFor(() => expect(mockAxiosInstance.get).toHaveBeenCalledWith('api/events', expect.objectContaining({
            params: { start_time: Date.UTC(2023, 0, 1) / 1000, end_time: Date.UTC(2024, 0, 1) / 1000 - 1 },
        })));
    });

    it('choosing a month directly updates the month in the URL', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(screen.getByRole('button', { name: 'Choose month, March 2024' }));
        await userEvent.click(screen.getByRole('button', { name: 'Jan' }));

        expect(window.location.search).toBe('?month=2024-01');
    });

    it('choosing a year directly updates the year in the URL', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(screen.getByRole('radio', { name: 'Year' }));
        await userEvent.click(screen.getByRole('button', { name: 'Choose year, 2024' }));
        await userEvent.selectOptions(screen.getByLabelText('Choose year'), '2022');

        expect(window.location.search).toBe('?year=2022');
    });

    it('period controls and segmented options meet the mobile touch target size', async () => {
        renderAt('/?month=2024-03');

        expect(screen.getByRole('button', { name: 'Previous month' })).toHaveClass('h-11', 'w-11');
        expect(screen.getByRole('radio', { name: 'Month' })).toHaveClass('min-h-11');
    });

    it('the year view totals the year and shows the charts for the counted categories', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(screen.getByRole('radio', { name: 'Year' }));

        expect(window.location.search).toBe('?year=2024');
        expect(await screen.findByTestId('year-charts')).toHaveTextContent('2024: Dining, Rent');
        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Filed spending in 2024$2,065.00');
        // Divided by the months with data (Jan–Feb in the breakdown), not the calendar months elapsed
        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('$1,032.50 a month (Jan–Feb)');
    });

    it('excluding rent takes it out of the totals and the charts', async () => {
        renderAt('/?year=2024');

        const rentToggle = await screen.findByRole('button', { name: 'Exclude rent' });
        await userEvent.click(rentToggle);

        expect(screen.getByRole('button', { name: 'Rent excluded ✕' })).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Filed spending in 2024, excluding rent$65.00'));
        expect(screen.getByText('Cash flow includes rent.')).toBeVisible();
        expect(screen.getByTestId('year-charts')).toHaveTextContent('2024: Dining');
    });

    it('filtering by tag keeps only expenses with that tag', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
        expect(screen.getByText('Category filters affect spending and its average. Tag filters apply to every total. Money in and savings include every category.')).toBeInTheDocument();
        await userEvent.type(screen.getByRole('searchbox', { name: 'Tag' }), 'friend');

        expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('Filed spending in March$60.00');
    });

    it('expenses listed by date link to their page, keeping the period for the way back', async () => {
        renderAt('/?month=2024-03');

        await userEvent.click(await screen.findByRole('radio', { name: 'By date' }));

        const links = within(screen.getByRole('region', { name: 'Expenses' })).getAllByRole('link');
        expect(links.map(link => link.getAttribute('href'))).toEqual(['/events/e_coffee?month=2024-03', '/events/e_dinner?month=2024-03', '/events/e_rent?month=2024-03']);
    });

    it('unfiled transactions from the period are flagged, and the comparison waits for them', async () => {
        const answer = mockAxiosInstance.get.getMockImplementation()!;
        mockAxiosInstance.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) =>
            url === 'api/line_items' && config?.params?.only_line_items_to_review
                ? { data: { data: [{ id: 'li_1', date: march(20), amount: 10, description: 'x', responsible_party: '', payment_method: 'Card' }] } }
                : answer(url, config));
        renderAt('/?month=2024-03');

        expect(await screen.findByRole('link', { name: /1 unfiled from March · totals incomplete/ })).toHaveAttribute('href', '/inbox?from=2024-03-01&to=2024-03-31');
        await waitFor(() => expect(screen.getByRole('region', { name: 'Summary' })).toHaveTextContent('An average month is $2,100.00 (Jan–Feb)'));
    });

    it('does not show the previous period total while the next period loads', async () => {
        renderAt('/?month=2024-03');
        const summary = await screen.findByRole('region', { name: 'Summary' });
        await waitFor(() => expect(summary).toHaveTextContent('$2,065.00'));

        const pendingRequests: { params?: Record<string, number>; resolve: (value: { data: { data: EventInterface[] } }) => void }[] = [];
        mockAxiosInstance.get.mockImplementation((url: string, config?: { params?: Record<string, number> }) => url === 'api/events'
            ? new Promise(resolve => { pendingRequests.push({ params: config?.params, resolve }); })
            : Promise.resolve({ data: { data: [] } }));
        await userEvent.click(screen.getByRole('button', { name: 'Next month' }));

        expect(summary).not.toHaveTextContent('$2,065.00');
        const aprilRequest = pendingRequests.find(request => request.params?.start_time === Date.UTC(2024, 3, 1) / 1000);
        expect(aprilRequest).toBeDefined();
        await act(async () => aprilRequest?.resolve({ data: { data: [] } }));
        await waitFor(() => expect(summary).toHaveTextContent('Filed spending in April$0.00'));
    });

    it('shows a retry action and hides totals when the period events fail to load', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/events') throw new Error('Request failed');
            return { data: { data: [] } };
        });
        renderAt('/?month=2024-03');

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load expenses for March.');
        expect(screen.getByRole('region', { name: 'Summary' })).not.toHaveTextContent('$2,065.00');
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('shows a retry action instead of a zero total when categories fail to load', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/categories') throw new Error('Request failed');
            if (url === 'api/events') return { data: { data: events } };
            return { data: { data: [] } };
        });
        renderAt('/?month=2024-03');

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load spending categories.');
        expect(screen.getByRole('region', { name: 'Summary' })).not.toHaveTextContent('$2,065.00');
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('does not claim a period is complete when unfiled transactions cannot be checked', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/line_items') throw new Error('Request failed');
            if (url === 'api/events') return { data: { data: events } };
            if (url === 'api/monthly_breakdown') return { data: { data: { Dining: [{ date: '1-2024', amount: 80 }, { date: '2-2024', amount: 120 }] } } };
            if (url === 'api/categories') return { data: { data: ['Dining', 'Income', 'Rent'].map(name => ({ id: name, name })) } };
            return { data: { data: [] } };
        });
        renderAt('/?month=2024-03');

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not check for unfiled transactions in March.');
        expect(screen.getByRole('region', { name: 'Summary' })).not.toHaveTextContent('than an average month');
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });
});
