import userEvent from '@testing-library/user-event';
import React from 'react';
import { MonthlyBreakdownData } from '../../hooks/useApi';
import { render, screen } from '../../utils/test-utils';
import YearCharts from '../charts/YearCharts';

// Recharts doesn't render in jsdom, so each chart reports the data it was given
jest.mock('../charts/StackedSpendingChart', () => ({
    __esModule: true,
    default: ({ data }: { data: MonthlyBreakdownData }) => <div data-testid="stacked">{JSON.stringify(data)}</div>,
}));
jest.mock('../charts/CumulativeSpendingChart', () => ({
    __esModule: true,
    default: ({ data }: { data: MonthlyBreakdownData }) => <div data-testid="cumulative">{Object.keys(data).join(',')}</div>,
}));
jest.mock('../charts/SpendingTable', () => ({
    __esModule: true,
    default: ({ onCellClick }: { onCellClick: (category: string, date: string) => void }) => (
        <button type="button" onClick={() => onCellClick('Dining', '3-2024')}>Dining in March</button>
    ),
}));
jest.mock('../charts/SpendingDrillDown', () => ({
    __esModule: true,
    default: ({ open, category, date }: { open: boolean; category: string; date: string }) => open ? <div role="dialog">{category} {date}</div> : null,
}));

const breakdown: MonthlyBreakdownData = {
    Dining: [{ date: '12-2023', amount: 40 }, { date: '3-2024', amount: 65 }],
    Rent: [{ date: '3-2024', amount: 2000 }],
};

describe('YearCharts', () => {
    it('the monthly chart shows only the chosen categories in the chosen year, and the yearly one every year', () => {
        render(<YearCharts breakdown={breakdown} categories={['Dining']} year="2024" events={[]} />);

        expect(JSON.parse(screen.getByTestId('stacked').textContent ?? '')).toEqual({ Dining: [{ date: '3-2024', amount: 65 }] });
        expect(screen.getByTestId('cumulative')).toHaveTextContent('Dining');
    });

    it('the table opens a month of one category', async () => {
        render(<YearCharts breakdown={breakdown} categories={['Dining', 'Rent']} year="2024" events={[]} />);

        await userEvent.click(screen.getByRole('button', { name: 'Show table' }));
        await userEvent.click(screen.getByRole('button', { name: 'Dining in March' }));

        expect(screen.getByRole('dialog')).toHaveTextContent('Dining 3-2024');
    });
});
