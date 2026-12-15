import userEvent from '@testing-library/user-event';
import React from 'react';
import { fireEvent, mockLineItem, render, screen, waitFor } from '../../utils/test-utils';
import LineItem, { LineItemCard } from '../LineItem';

describe('LineItem', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.history.pushState({}, '', '/');
    });

    describe('Rendering', () => {
        it('line item data is displayed correctly', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} /></tbody></table>
            );

            expect(screen.getByText('Test transaction')).toBeInTheDocument();
            expect(screen.getByText('Test Store')).toBeInTheDocument();
            expect(screen.getByText('credit_card')).toBeInTheDocument();
            expect(screen.getByText('$50.00')).toBeInTheDocument();
            expect(screen.queryByText('Out')).not.toBeInTheDocument();
        });

        it('date is formatted correctly', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} /></tbody></table>
            );

            // The mock date is 1640995200 which should format to Jan 1, 2022
            expect(screen.getByText('Jan 1, 2022')).toBeInTheDocument();
        });

        it('table cells are rendered in correct order', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} /></tbody></table>
            );

            const cells = screen.getAllByRole('cell');
            expect(cells).toHaveLength(3);
            expect(cells[0]).toHaveTextContent('Jan 1, 2022');
            expect(cells[1]).toHaveTextContent('Test transactioncredit_card•Test Store');
            expect(cells[2]).toHaveTextContent('$50.00');
        });

        it('bank transactions lead with the merchant name and show the statement text as detail', () => {
            render(
                <table><tbody><LineItem lineItem={{ ...mockLineItem, source: 'stripe_api', description: 'WHOLEFDS #123', responsible_party: 'Whole Foods' }} /></tbody></table>
            );

            expect(screen.getAllByRole('cell')[1]).toHaveTextContent('Whole Foodscredit_card•WHOLEFDS #123');
        });

        it('renders the view details action in a dedicated actions cell', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} detailPath="/line_items/1" /></tbody></table>
            );

            const cells = screen.getAllByRole('cell');
            const amountCell = screen.getByText('$50.00').closest('td');
            const actionsCell = screen.getByRole('link', { name: 'View details for Test transaction' }).closest('td');

            expect(cells).toHaveLength(4);
            expect(amountCell).not.toBe(actionsCell);
            expect(cells[2]).toBe(amountCell);
            expect(cells[3]).toBe(actionsCell);
        });
    });

    describe('User Interactions', () => {
        it('view details action opens the detail path', async () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} detailPath="/line_items/1" /></tbody></table>
            );

            await userEvent.click(screen.getByRole('link', { name: 'View details for Test transaction' }));

            await waitFor(() => {
                expect(window.location.pathname).toBe('/line_items/1');
            });
        });

        it('clicking or pressing Enter on a row does not open details', async () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} detailPath="/line_items/1" /></tbody></table>
            );

            const description = screen.getByText('Test transaction');
            await userEvent.click(description);
            fireEvent.keyDown(description, { key: 'Enter' });

            expect(window.location.pathname).toBe('/');
        });

        it('mobile cards expose a direct view details action', async () => {
            render(
                <LineItemCard
                    lineItem={mockLineItem}
                    detailPath="/line_items/1"
                />
            );

            await userEvent.click(screen.getByRole('link', { name: 'View details for Test transaction' }));

            await waitFor(() => {
                expect(window.location.pathname).toBe('/line_items/1');
            });
        });

    });

    describe('Date Formatting', () => {
        it('different dates are formatted correctly', () => {
            const testCases = [
                { date: 1640995200, expected: 'Jan 1, 2022' }, // 2022-01-01
                { date: 1672531200, expected: 'Jan 1, 2023' }, // 2023-01-01
                { date: 1704067200, expected: 'Jan 1, 2024' }, // 2024-01-01
                { date: 1640995200 + 86400, expected: 'Jan 2, 2022' }, // 2022-01-02
            ];

            testCases.forEach(({ date, expected }) => {
                const lineItemWithDate = { ...mockLineItem, date };
                render(
                    <table><tbody><LineItem lineItem={lineItemWithDate} /></tbody></table>
                );
                expect(screen.getByText(expected)).toBeInTheDocument();
            });
        });

        it('edge case dates are handled correctly', () => {
            // Test end of year
            const endOfYearLineItem = { ...mockLineItem, date: 1672531199 }; // 2022-12-31 23:59:59
            render(
                <table><tbody><LineItem lineItem={endOfYearLineItem} /></tbody></table>
            );
            expect(screen.getByText('Dec 31, 2022')).toBeInTheDocument();
        });
    });

    describe('Props Handling', () => {
        it('different line item data types are handled correctly', () => {
            const testLineItem = {
                ...mockLineItem,
                id: 'test-id',
                date: 1640995200,
                payment_method: 'cash',
                description: 'Cash transaction',
                responsible_party: 'Local Store',
                amount: 25.50,
            };

            render(
                <table><tbody><LineItem lineItem={testLineItem} /></tbody></table>
            );

            expect(screen.getByText('Cash transaction')).toBeInTheDocument();
            expect(screen.getByText('Local Store')).toBeInTheDocument();
            expect(screen.getByText('cash')).toBeInTheDocument();
            expect(screen.getByText('$25.50')).toBeInTheDocument();
        });

        it('zero amount is displayed correctly', () => {
            const zeroAmountLineItem = { ...mockLineItem, amount: 0 };
            render(
                <table><tbody><LineItem lineItem={zeroAmountLineItem} /></tbody></table>
            );

            expect(screen.getByText('$0.00')).toBeInTheDocument();
            expect(screen.queryByText('Balanced')).not.toBeInTheDocument();
        });

        it('money coming in is shown with a plus sign, so it can\'t be mistaken for spending', () => {
            render(
                <table><tbody><LineItem lineItem={{ ...mockLineItem, amount: -50 }} /></tbody></table>
            );

            expect(screen.getByText('+$50.00')).toBeInTheDocument();
        });

        it('large amounts are displayed correctly', () => {
            const largeAmountLineItem = { ...mockLineItem, amount: 999999.99 };
            render(
                <table><tbody><LineItem lineItem={largeAmountLineItem} /></tbody></table>
            );

            expect(screen.getByText('$999,999.99')).toBeInTheDocument();
        });

        it('empty strings in text fields are handled correctly', () => {
            const emptyFieldsLineItem = {
                ...mockLineItem,
                description: '',
                responsible_party: '',
            };
            render(
                <table><tbody><LineItem lineItem={emptyFieldsLineItem} /></tbody></table>
            );

            const cells = screen.getAllByRole('cell');
            expect(cells).toHaveLength(3);
            expect(cells[1]).toHaveTextContent(/^credit_card$/);
        });
    });

    describe('Accessibility', () => {
        it('table structure is proper', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} /></tbody></table>
            );

            const row = screen.getByRole('row');
            expect(row).toBeInTheDocument();
        });

        it('table cell structure is maintained', () => {
            render(
                <table><tbody><LineItem lineItem={mockLineItem} /></tbody></table>
            );

            const cells = screen.getAllByRole('cell');
            expect(cells.length).toBeGreaterThan(0);
            cells.forEach(cell => {
                expect(cell.tagName).toBe('TD');
            });
        });
    });

    describe('Edge Cases', () => {
        it('line item with missing properties is handled correctly', () => {
            const incompleteLineItem = {
                _id: 'incomplete',
                id: 'incomplete',
                date: 1640995200,
                // Missing other properties
            } as any;

            render(
                <table><tbody><LineItem lineItem={incompleteLineItem} /></tbody></table>
            );

            // Should render without crashing
            expect(screen.getByText('Jan 1, 2022')).toBeInTheDocument();
        });
    });
});
