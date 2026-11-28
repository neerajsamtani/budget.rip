import { fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { useLineItems } from '../../contexts/LineItemsContext';
import { render, screen, setViewportWidth, waitFor, within } from '../../utils/test-utils';
import LineItemsToReviewPage from '../LineItemsToReviewPage';

// Mock the context
const mockDispatch = jest.fn();
const mockRetry = jest.fn();
const mockAcceptSuggestion = jest.fn();
const mockRejectSuggestion = jest.fn();
jest.mock('../../contexts/LineItemsContext', () => ({
    useLineItems: jest.fn(),
    useLineItemsDispatch: jest.fn(() => mockDispatch),
}));
jest.mock('../../hooks/useApi', () => ({
    usePaymentMethods: () => ({
        data: [
            { id: 'pm-credit', name: 'credit_card', type: 'card', is_active: true },
            { id: 'pm-cash', name: 'cash', type: 'cash', is_active: true },
            { id: 'pm-debit', name: 'debit_card', type: 'card', is_active: true },
        ],
        error: null,
    }),
    useAcceptEventSuggestion: () => ({
        mutateAsync: mockAcceptSuggestion,
        isPending: false,
    }),
    useRejectEventSuggestion: () => ({
        mutateAsync: mockRejectSuggestion,
        isPending: false,
    }),
    useCategories: () => mockUseCategories(),
}));
const mockAnnounceEvent = jest.fn();
jest.mock('../../hooks/useEventCreatedToast', () => ({
    useEventCreatedToast: () => mockAnnounceEvent,
}));
const mockCategories = {
    data: [
        { id: 'cat_dining', name: 'Dining' },
        { id: 'cat_groceries', name: 'Groceries' },
        { id: 'cat_subscription', name: 'Subscription' },
    ],
    isPending: false,
    isError: false,
};
const mockUseCategories = jest.fn(() => mockCategories);

// Mock the components
jest.mock('../../components/CreateManualTransactionModal', () => {
    return function MockCreateManualTransactionModal({ show, onHide }: { show: boolean; onHide: () => void }) {
        return show ? (
            <div data-testid="manual-transaction-modal">
                <button onClick={onHide}>Close Manual Modal</button>
            </div>
        ) : null;
    };
});

jest.mock('../../components/CreateSplitwiseExpenseModal', () => {
    return function MockCreateSplitwiseExpenseModal({ show, onHide }: { show: boolean; onHide: () => void }) {
        return show ? (
            <div data-testid="splitwise-expense-modal">
                <button onClick={onHide}>Close Splitwise Modal</button>
            </div>
        ) : null;
    };
});

jest.mock('../../components/CreateEventModal', () => {
    return function MockCreateEventModal({ show, onHide }: { show: boolean; onHide: () => void }) {
        return show ? (
            <div data-testid="event-modal">
                <button onClick={onHide}>Close Event Modal</button>
            </div>
        ) : null;
    };
});

jest.mock('../../components/LineItem', () => {
    interface MockLineItemProps {
        lineItem: {
            id: string;
            date: number;
            payment_method?: string;
            description?: string;
            responsible_party?: string;
            amount?: number;
        };
        showCheckBox?: boolean;
        isChecked?: boolean;
        onToggle?: (lineItemId: string) => void;
        handleToggle?: () => void;
        amountStatus?: string;
        suggestion?: React.ReactNode;
    }

    const MockLineItem = function ({ lineItem, showCheckBox, onToggle, suggestion }: MockLineItemProps) {
        return (
            <tr data-testid={`line-item-${lineItem.id}`}>
                <td>{showCheckBox ? <button role="checkbox" aria-checked="false" data-testid={`toggle-${lineItem.id}`} onKeyDown={(event) => event.preventDefault()} onClick={() => onToggle?.(lineItem.id)}>Checkbox</button> : 'No Checkbox'}</td>
                <td>{new Date(lineItem.date * 1000).toLocaleDateString()}</td>
                <td>{lineItem.payment_method || ''}</td>
                <td>{lineItem.description || ''}</td>
                <td>{lineItem.responsible_party || ''}</td>
                <td>${(lineItem.amount || 0).toFixed(2)}</td>
                {suggestion !== undefined && <td>{suggestion}</td>}
            </tr>
        );
    };
    // Export LineItemCard for mobile view
    const MockLineItemCard = function ({ lineItem, suggestion }: MockLineItemProps) {
        return (
            <div data-testid={`line-item-card-${lineItem.id}`}>
                <span>{lineItem.description || ''}</span>
                <span>${(lineItem.amount || 0).toFixed(2)}</span>
                {suggestion}
            </div>
        );
    };
    return {
        __esModule: true,
        default: MockLineItem,
        LineItemCard: MockLineItemCard,
    };
});

const mockUseLineItems = useLineItems as jest.MockedFunction<typeof useLineItems>;

const mockLineItems = [
    {
        _id: '1',
        id: '1',
        date: 1640995200,
        payment_method: 'credit_card',
        description: 'Test transaction 1',
        responsible_party: 'Test Store 1',
        amount: 50.00,
        isSelected: false,
    },
    {
        _id: '2',
        id: '2',
        date: 1640995200,
        payment_method: 'cash',
        description: 'Test transaction 2',
        responsible_party: 'Test Store 2',
        amount: 100.00,
        isSelected: false,
    },
    {
        _id: '3',
        id: '3',
        date: 1640995200,
        payment_method: 'debit_card',
        description: 'Test transaction 3',
        responsible_party: 'Test Store 3',
        amount: 25.00,
        isSelected: false,
    }
];

const mockLineItemsWithSelection = [
    {
        _id: '1',
        id: '1',
        date: 1640995200,
        payment_method: 'credit_card',
        description: 'Test transaction 1',
        responsible_party: 'Test Store 1',
        amount: 50.00,
        isSelected: true,
    },
    {
        _id: '2',
        id: '2',
        date: 1640995200,
        payment_method: 'cash',
        description: 'Test transaction 2',
        responsible_party: 'Test Store 2',
        amount: 100.00,
        isSelected: false,
    },
    {
        _id: '3',
        id: '3',
        date: 1640995200,
        payment_method: 'debit_card',
        description: 'Test transaction 3',
        responsible_party: 'Test Store 3',
        amount: 25.00,
        isSelected: false,
    }
];

async function openAddMenu() {
    await userEvent.click(screen.getByRole('button', { name: /add transaction/i }));
}

describe('LineItemsToReviewPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAcceptSuggestion.mockResolvedValue({ name: 'Spotify' });
        mockRejectSuggestion.mockResolvedValue(undefined);
        mockUseCategories.mockReturnValue(mockCategories);
        mockUseLineItems.mockReturnValue({ lineItems: mockLineItems, isPending: false });
        setViewportWidth(1280);
    });

    // Each layout renders its own suggestion markup, so run these against both.
    describe.each([['the desktop table', 1280], ['mobile cards', 1279]])('Event suggestions in %s', (_layout, width) => {
        beforeEach(() => setViewportWidth(width));

        const suggestedLineItem = {
            ...mockLineItems[0],
            event_suggestion: {
                id: 'es_1',
                name: 'Spotify',
                category_id: 'cat_subscription',
                category: 'Subscription',
                matched_hint_name: 'Spotify purchases',
                source: 'event_hint' as const,
                source_metadata: null,
            },
        };
        const stripeLineItem = {
            ...mockLineItems[0],
            source: 'stripe_api',
            responsible_party: 'Whole Foods',
            event_suggestion: {
                id: 'es_2',
                name: 'Whole Foods',
                category_id: 'cat_groceries',
                category: 'Groceries',
                matched_hint_name: null,
                source: 'stripe_personal_finance' as const,
                source_metadata: { mapping_version: 1, primary_label: 'food_and_drink', detailed_label: 'groceries', confidence_level: 'high' },
            },
        };

        const suggestionGroup = (lineItem: { description: string }) => screen.getByRole('group', { name: `Suggested event for ${lineItem.description}` });
        async function openEditor(lineItem: { description: string }) {
            await userEvent.click(screen.getByRole('button', { name: `Edit suggestion for ${lineItem.description}` }));
            return screen.getByRole('dialog', { name: `Edit suggested event for ${lineItem.description}` });
        }

        it('a suggestion shows its event name, category and why it was suggested', () => {
            mockUseLineItems.mockReturnValue({ lineItems: [suggestedLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            expect(suggestionGroup(suggestedLineItem)).toHaveTextContent('SpotifySubscriptionSuggested · Hint: Spotify purchases');
        });

        it('accepting a suggestion creates its event and removes the line item', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [suggestedLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            await userEvent.click(screen.getByRole('button', { name: `Accept suggestion for ${suggestedLineItem.description}` }));

            await waitFor(() => {
                expect(mockAcceptSuggestion).toHaveBeenCalledWith({ suggestionId: 'es_1', name: 'Spotify', categoryId: 'cat_subscription' });
                expect(mockDispatch).toHaveBeenCalledWith({ type: 'remove_line_items', lineItemIds: ['1'] });
            });
        });

        it('a suggestion accepted from the editor uses the edited event name', async () => {
            mockAcceptSuggestion.mockResolvedValue({ name: 'Monthly Spotify' });
            mockUseLineItems.mockReturnValue({ lineItems: [suggestedLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(suggestedLineItem);
            const nameInput = within(editor).getByRole('textbox', { name: 'Event name' });
            await userEvent.clear(nameInput);
            await userEvent.type(nameInput, 'Monthly Spotify');
            await userEvent.click(within(editor).getByRole('button', { name: 'Create event' }));

            await waitFor(() => {
                expect(mockAcceptSuggestion).toHaveBeenCalledWith({ suggestionId: 'es_1', name: 'Monthly Spotify', categoryId: 'cat_subscription' });
                expect(mockDispatch).toHaveBeenCalledWith({ type: 'remove_line_items', lineItemIds: ['1'] });
            });
        });

        it('edits closed with Done stay in the suggestion until it is accepted', async () => {
            mockAcceptSuggestion.mockResolvedValue({ name: 'Whole Foods' });
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(stripeLineItem);
            await userEvent.click(within(editor).getByRole('combobox', { name: 'Category' }));
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));
            await userEvent.click(within(editor).getByRole('button', { name: 'Done' }));

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(suggestionGroup(stripeLineItem)).toHaveTextContent('Whole FoodsDining');
            await userEvent.click(screen.getByRole('button', { name: `Accept suggestion for ${stripeLineItem.description}` }));

            await waitFor(() => {
                expect(mockAcceptSuggestion).toHaveBeenCalledWith({ suggestionId: 'es_2', name: 'Whole Foods', categoryId: 'cat_dining' });
                expect(mockDispatch).toHaveBeenCalledWith({ type: 'remove_line_items', lineItemIds: ['1'] });
            });
        });

        it('rejects a suggestion without removing the line item', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [suggestedLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            await userEvent.click(screen.getByRole('button', { name: /dismiss suggestion/i }));

            await waitFor(() => {
                expect(mockRejectSuggestion).toHaveBeenCalledWith('es_1');
                expect(mockDispatch).toHaveBeenCalledWith({ type: 'dismiss_event_suggestion', lineItemId: '1' });
            });
            expect(mockDispatch).not.toHaveBeenCalledWith({ type: 'remove_line_items', lineItemIds: ['1'] });
        });

        it('the category picker explains that Stripe suggested the category', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(stripeLineItem);
            const categorySelect = within(editor).getByRole('combobox', { name: 'Category' });
            expect(categorySelect).toHaveTextContent('Groceries');
            expect(categorySelect).toHaveAccessibleDescription('Suggested · Stripe: Groceries');
        });

        it('a suggestion whose category was deleted needs a category before it can be accepted', async () => {
            const uncategorized = { ...stripeLineItem, event_suggestion: { ...stripeLineItem.event_suggestion, category_id: null, category: null } };
            mockUseLineItems.mockReturnValue({ lineItems: [uncategorized], isPending: false });
            render(<LineItemsToReviewPage />);

            const acceptButton = screen.getByRole('button', { name: `Accept suggestion for ${stripeLineItem.description}` });
            expect(suggestionGroup(stripeLineItem)).toHaveTextContent('Whole FoodsNeeds a category');
            expect(acceptButton).toBeDisabled();

            const editor = await openEditor(stripeLineItem);
            expect(within(editor).getByRole('button', { name: 'Create event' })).toBeDisabled();
            await userEvent.click(within(editor).getByRole('combobox', { name: 'Category' }));
            await userEvent.click(screen.getByRole('option', { name: 'Groceries' }));
            expect(within(editor).getByRole('button', { name: 'Create event' })).toBeEnabled();
            expect(acceptButton).toBeEnabled();
        });

        it('the suggested category is shown while categories are still loading', () => {
            mockUseCategories.mockReturnValue({ data: undefined, isPending: true, isError: false } as never);
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            expect(suggestionGroup(stripeLineItem)).toHaveTextContent('Whole FoodsGroceries');
        });

        it('the category picker says when categories could not be loaded', async () => {
            mockUseCategories.mockReturnValue({ data: undefined, isPending: false, isError: true } as never);
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(stripeLineItem);
            expect(within(editor).getByRole('combobox', { name: 'Category' })).toHaveTextContent('Groceries');
            await userEvent.click(within(editor).getByRole('combobox', { name: 'Category' }));

            expect(screen.getByRole('option', { name: "Categories couldn't be loaded" })).toHaveAttribute('aria-disabled', 'true');
        });

        it('a Stripe suggestion accepted unchanged is not announced as corrected', async () => {
            mockAcceptSuggestion.mockResolvedValue({ name: 'Whole Foods' });
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            await userEvent.click(screen.getByRole('button', { name: `Accept suggestion for ${stripeLineItem.description}` }));

            await waitFor(() => expect(mockAnnounceEvent).toHaveBeenCalledWith('Whole Foods', [{ source: 'stripe_api', responsible_party: 'Whole Foods' }], { id: 'cat_groceries', name: 'Groceries' }, false));
        });

        it('a changed Stripe suggestion is announced as corrected', async () => {
            mockAcceptSuggestion.mockResolvedValue({ name: 'Whole Foods' });
            mockUseLineItems.mockReturnValue({ lineItems: [stripeLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(stripeLineItem);
            await userEvent.click(within(editor).getByRole('combobox', { name: 'Category' }));
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));
            await userEvent.click(within(editor).getByRole('button', { name: 'Create event' }));

            await waitFor(() => expect(mockAnnounceEvent).toHaveBeenCalledWith('Whole Foods', [{ source: 'stripe_api', responsible_party: 'Whole Foods' }], { id: 'cat_dining', name: 'Dining' }, true));
        });

        it('changing an event hint\'s suggestion is not announced as corrected, since the hint would still win', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [suggestedLineItem], isPending: false });
            render(<LineItemsToReviewPage />);

            const editor = await openEditor(suggestedLineItem);
            await userEvent.click(within(editor).getByRole('combobox', { name: 'Category' }));
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));
            await userEvent.click(within(editor).getByRole('button', { name: 'Create event' }));

            await waitFor(() => expect(mockAnnounceEvent).toHaveBeenCalledWith('Spotify', [{ source: undefined, responsible_party: 'Test Store 1' }], { id: 'cat_dining', name: 'Dining' }, false));
        });
    });

    describe('Rendering', () => {
        it('renders the page title', () => {
            render(<LineItemsToReviewPage />);
            expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Review Line Items');
        });

        it('renders the table with correct headers', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByText('Select')).toBeInTheDocument();
            expect(screen.getByText('Date')).toBeInTheDocument();
            expect(screen.getByText('Transaction')).toBeInTheDocument();
            expect(screen.getByText('Suggested event')).toBeInTheDocument();
            expect(screen.getByText('Amount')).toBeInTheDocument();
            expect(screen.getByText('Actions')).toBeInTheDocument();
        });

        it('renders line items in the table', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByTestId('line-item-1')).toBeInTheDocument();
            expect(screen.getByTestId('line-item-2')).toBeInTheDocument();
            expect(screen.getByTestId('line-item-3')).toBeInTheDocument();
        });

        it('renders line items with correct data', () => {
            render(<LineItemsToReviewPage />);

            // Check first line item data in the desktop table row
            const tableRow = screen.getByTestId('line-item-1');
            expect(tableRow).toHaveTextContent('Test transaction 1');
            expect(tableRow).toHaveTextContent('Test Store 1');
            expect(tableRow).toHaveTextContent('$50.00');
            expect(tableRow).toHaveTextContent('credit_card');
        });

        it('renders action buttons in the navbar', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });

        it('shows checkboxes for line items', () => {
            render(<LineItemsToReviewPage />);

            // Check desktop table rows for checkbox (not mobile cards)
            const tableRows = [
                screen.getByTestId('line-item-1'),
                screen.getByTestId('line-item-2'),
                screen.getByTestId('line-item-3'),
            ];
            tableRows.forEach(item => {
                expect(item).toHaveTextContent('Checkbox');
            });
        });

        it('handles empty line items gracefully', () => {
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });

        it('handles null line items gracefully', () => {
            mockUseLineItems.mockReturnValue({ lineItems: null as any, isPending: false });
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });
    });

    describe('Modal Management', () => {
        it('opens manual transaction modal when button is clicked', async () => {
            render(<LineItemsToReviewPage />);

            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create manual transaction/i }));

            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();
        });

        it('opens event modal when button is clicked', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            const eventButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(eventButton);

            expect(screen.getByTestId('event-modal')).toBeInTheDocument();
        });

        it('opens splitwise expense modal when button is clicked', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create splitwise expense/i }));

            expect(screen.getByTestId('splitwise-expense-modal')).toBeInTheDocument();
        });

        it('closes manual transaction modal when onHide is called', async () => {
            render(<LineItemsToReviewPage />);

            // Open modal
            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create manual transaction/i }));
            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();

            // Close modal
            const closeButton = screen.getByRole('button', { name: /close manual modal/i });
            await userEvent.click(closeButton);

            expect(screen.queryByTestId('manual-transaction-modal')).not.toBeInTheDocument();
        });

        it('closes event modal when onHide is called', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            // Open modal
            const eventButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(eventButton);
            expect(screen.getByTestId('event-modal')).toBeInTheDocument();

            // Close modal
            const closeButton = screen.getByRole('button', { name: /close event modal/i });
            await userEvent.click(closeButton);

            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();
        });

        it('only one modal can be open at a time', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            const eventButton = screen.getByRole('button', { name: /create event/i });

            // Open manual transaction modal first
            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create manual transaction/i }));
            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();
            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();

            // Opening event modal closes manual transaction modal
            await userEvent.click(eventButton);
            expect(screen.queryByTestId('manual-transaction-modal')).not.toBeInTheDocument();
            expect(screen.getByTestId('event-modal')).toBeInTheDocument();
        });

        it('does not open event modal when button is clicked with no selected line items', async () => {
            render(<LineItemsToReviewPage />);

            const eventButton = screen.getByRole('button', { name: /create event/i });

            // Button should be disabled
            expect(eventButton).toBeDisabled();

            // Attempt to click the button (should not open modal)
            await userEvent.click(eventButton);

            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();
        });
    });

    describe('Keyboard Interactions', () => {
        it('opens event modal when Enter key is pressed', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            // Simulate Enter key press
            fireEvent.keyDown(document, { key: 'Enter' });

            await waitFor(() => {
                expect(screen.getByTestId('event-modal')).toBeInTheDocument();
            });
        });

        it('opens event modal when Enter is pressed after selecting a checkbox', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            const checkbox = screen.getByTestId('toggle-1');
            checkbox.focus();
            fireEvent.keyDown(checkbox, { key: 'Enter' });

            await waitFor(() => {
                expect(screen.getByTestId('event-modal')).toBeInTheDocument();
            });
        });

        it('does not open event modal for other key presses', async () => {
            render(<LineItemsToReviewPage />);

            // Simulate other key presses
            fireEvent.keyDown(document, { key: 'Space' });
            fireEvent.keyDown(document, { key: 'Tab' });
            fireEvent.keyDown(document, { key: 'Escape' });

            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();
        });

        it('can open event modal multiple times with Enter key', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            // First Enter press
            fireEvent.keyDown(document, { key: 'Enter' });
            await waitFor(() => {
                expect(screen.getByTestId('event-modal')).toBeInTheDocument();
            });

            // Close modal
            const closeButton = screen.getByRole('button', { name: /close event modal/i });
            await userEvent.click(closeButton);

            // Second Enter press
            fireEvent.keyDown(document, { key: 'Enter' });
            await waitFor(() => {
                expect(screen.getByTestId('event-modal')).toBeInTheDocument();
            });
        });

        it('does not open event modal when Enter key is pressed with no selected line items', async () => {
            render(<LineItemsToReviewPage />);

            // Simulate Enter key press
            fireEvent.keyDown(document, { key: 'Enter' });

            // Modal should not appear
            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();
        });

        it('does not open event modal when Enter key is pressed while manual transaction modal is open', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            // Open manual transaction modal first
            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create manual transaction/i }));
            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();

            // Press Enter - should not open event modal
            fireEvent.keyDown(document, { key: 'Enter' });

            // Manual modal should still be open, event modal should not appear
            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();
            expect(screen.queryByTestId('event-modal')).not.toBeInTheDocument();
        });
    });

    describe('Event Listener Management', () => {
        it('adds and removes event listeners correctly', () => {
            const addEventListenerSpy = jest.spyOn(document, 'addEventListener');
            const removeEventListenerSpy = jest.spyOn(document, 'removeEventListener');

            const { unmount } = render(<LineItemsToReviewPage />);

            expect(addEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), true);

            unmount();

            expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), true);

            addEventListenerSpy.mockRestore();
            removeEventListenerSpy.mockRestore();
        });
    });

    describe('Accessibility', () => {
        it('has proper heading structure', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
        });

        it('has proper table structure', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('table')).toBeInTheDocument();
            const rowgroups = screen.getAllByRole('rowgroup');
            expect(rowgroups).toHaveLength(2); // thead and tbody
            expect(rowgroups[0].tagName).toBe('THEAD');
            expect(rowgroups[1].tagName).toBe('TBODY');
        });

        it('has proper button labels', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });

        it('indicates keyboard shortcut in button text', () => {
            render(<LineItemsToReviewPage />);

            // The (↵) is hidden on mobile via CSS, but still present in the DOM
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });
    });

    describe('Component Integration', () => {
        it('passes correct props to LineItem components', () => {
            render(<LineItemsToReviewPage />);

            // Check desktop table rows (line-item-1, etc.) - 3 items
            const tableRows = [
                screen.getByTestId('line-item-1'),
                screen.getByTestId('line-item-2'),
                screen.getByTestId('line-item-3'),
            ];
            expect(tableRows).toHaveLength(3);

            // Check that each table row shows "Checkbox" indicating showCheckBox=true
            tableRows.forEach(item => {
                expect(item).toHaveTextContent('Checkbox');
            });
        });

        it('dispatch is called with toggle action when a line item is clicked', async () => {
            render(<LineItemsToReviewPage />);

            const toggleButton = screen.getByTestId('toggle-1');
            await userEvent.click(toggleButton);

            expect(mockDispatch).toHaveBeenCalledWith({
                type: 'toggle_line_item_select',
                lineItemId: '1',
            });
        });

        it('passes correct props to CreateManualTransactionModal', async () => {
            render(<LineItemsToReviewPage />);

            await openAddMenu();
            await userEvent.click(screen.getByRole('button', { name: /create manual transaction/i }));

            expect(screen.getByTestId('manual-transaction-modal')).toBeInTheDocument();
        });

        it('passes correct props to CreateEventModal', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            const eventButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(eventButton);

            expect(screen.getByTestId('event-modal')).toBeInTheDocument();
        });
    });

    describe('Styling and Layout', () => {
        it('renders navbar with fixed-bottom class', () => {
            render(<LineItemsToReviewPage />);

            // Check for the fixed bottom container with buttons
            const bottomContainer = document.querySelector('.fixed.bottom-0');
            expect(bottomContainer).toBeInTheDocument();

            // Verify buttons are present in the fixed bottom area
            const eventButton = screen.getByRole('button', { name: /create event/i });
            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(eventButton).toBeInTheDocument();
        });

        it('renders table with correct shadcn classes', () => {
            render(<LineItemsToReviewPage />);

            const table = screen.getByRole('table');
            expect(table).toHaveClass('w-full', 'caption-bottom', 'text-sm');
            expect(table).toHaveAttribute('data-slot', 'table');
        });

        it('renders buttons with correct attributes', () => {
            render(<LineItemsToReviewPage />);

            const eventButton = screen.getByRole('button', { name: /create event/i });

            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(eventButton).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /add transaction/i })).toHaveAttribute('data-slot', 'popover-trigger');
            expect(eventButton).toHaveAttribute('data-slot', 'button');
        });
    });

    describe('Edge Cases', () => {
        it('handles line items with missing properties gracefully', () => {
            const incompleteLineItems = [
                {
                    _id: '1',
                    id: '1',
                    date: 1640995200,
                    // Missing other properties
                } as any
            ];
            mockUseLineItems.mockReturnValue({ lineItems: incompleteLineItems, isPending: false });

            render(<LineItemsToReviewPage />);

            expect(screen.getByTestId('line-item-1')).toBeInTheDocument();
        });

        it('handles very large amounts correctly', () => {
            const largeAmountLineItems = [
                {
                    ...mockLineItems[0],
                    amount: 999999.99,
                }
            ];
            mockUseLineItems.mockReturnValue({ lineItems: largeAmountLineItems, isPending: false });

            render(<LineItemsToReviewPage />);

            expect(screen.getByText('$999999.99')).toBeInTheDocument();
        });

        it('handles zero amounts correctly', () => {
            const zeroAmountLineItems = [
                {
                    ...mockLineItems[0],
                    amount: 0,
                }
            ];
            mockUseLineItems.mockReturnValue({ lineItems: zeroAmountLineItems, isPending: false });

            render(<LineItemsToReviewPage />);

            expect(screen.getByText('$0.00')).toBeInTheDocument();
        });
    });

    describe('Responsive Layout', () => {
        it('renders mobile card layout', () => {
            setViewportWidth(1279);
            render(<LineItemsToReviewPage />);

            // Mobile card layout should render line item cards
            expect(screen.getByTestId('line-item-card-1')).toBeInTheDocument();
            expect(screen.getByTestId('line-item-card-2')).toBeInTheDocument();
            expect(screen.getByTestId('line-item-card-3')).toBeInTheDocument();
        });

        it('renders desktop table layout', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('table')).toBeInTheDocument();
            const rowgroups = screen.getAllByRole('rowgroup');
            expect(rowgroups).toHaveLength(2); // thead and tbody
        });

        it('wide screens render only the table', () => {
            render(<LineItemsToReviewPage />);

            expect(screen.getByTestId('line-item-1')).toBeInTheDocument();
            expect(screen.queryByTestId('line-item-card-1')).not.toBeInTheDocument();
        });

        it('screens narrower than the xl breakpoint render only cards', () => {
            setViewportWidth(1279);
            render(<LineItemsToReviewPage />);

            expect(screen.getByTestId('line-item-card-1')).toBeInTheDocument();
            expect(screen.queryByRole('table')).not.toBeInTheDocument();
        });

        it('mobile cards show correct data', () => {
            setViewportWidth(1279);
            render(<LineItemsToReviewPage />);

            const mobileCard = screen.getByTestId('line-item-card-1');
            expect(mobileCard).toHaveTextContent('Test transaction 1');
            expect(mobileCard).toHaveTextContent('$50.00');
        });

        it('desktop table shows correct data', () => {
            render(<LineItemsToReviewPage />);

            const tableRow = screen.getByTestId('line-item-1');
            expect(tableRow).toHaveTextContent('Test transaction 1');
            expect(tableRow).toHaveTextContent('$50.00');
            expect(tableRow).toHaveTextContent('credit_card');
        });

        it('renders fixed bottom bar with buttons on both layouts', () => {
            render(<LineItemsToReviewPage />);

            const bottomContainer = document.querySelector('.fixed.bottom-0');
            expect(bottomContainer).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /add transaction/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });
    });

    describe('Review filters and selection summary', () => {
        it('combines search, payment method, and date filters without changing the queue count', async () => {
            const filteredItems = [
                { ...mockLineItems[0], description: 'Coffee shop', responsible_party: 'Alex', date: 1640995200 },
                { ...mockLineItems[1], description: 'Coffee shop', responsible_party: 'Sam', date: 1641081600 },
            ];
            mockUseLineItems.mockReturnValue({ lineItems: filteredItems, isPending: false });
            render(<LineItemsToReviewPage />);

            await userEvent.type(screen.getByRole('searchbox', { name: /search review transactions/i }), 'coffee');
            await userEvent.click(screen.getByRole('combobox'));
            await userEvent.click(screen.getByRole('option', { name: 'credit_card' }));
            fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2022-01-01' } });
            fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2022-01-01' } });

            expect(screen.getByText(/to review/)).toHaveTextContent('1 of 2');
            expect(screen.getByTestId('line-item-1')).toBeInTheDocument();
            expect(screen.queryByTestId('line-item-2')).not.toBeInTheDocument();
        });

        it('keeps hidden selections in the total and clears every selection explicitly', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItemsWithSelection, isPending: false });
            render(<LineItemsToReviewPage />);

            await userEvent.type(screen.getByRole('searchbox', { name: /search review transactions/i }), 'Store 2');

            expect(screen.getByText(/to review/)).toHaveTextContent('1 of 3');
            expect(screen.getByText('1 selected')).toBeInTheDocument();
            expect(screen.getByText('1 selected hidden by filters')).toBeInTheDocument();

            await userEvent.click(screen.getByRole('button', { name: /clear selection/i }));
            expect(mockDispatch).toHaveBeenCalledWith({ type: 'clear_line_item_selection' });
        });

        it('shows a distinct empty state and clear filters action for unmatched filters', async () => {
            render(<LineItemsToReviewPage />);

            await userEvent.type(screen.getByRole('searchbox', { name: /search review transactions/i }), 'does not exist');

            expect(screen.getByText('No matching transactions')).toBeInTheDocument();
            // One in the filter panel, one in the empty state.
            expect(screen.getAllByRole('button', { name: /clear filters/i })).toHaveLength(2);
            expect(screen.queryByText('All caught up')).not.toBeInTheDocument();
        });

        it('keeps load failures separate from empty states and retries the review query', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false, error: new Error('offline'), refetch: mockRetry });
            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('alert')).toHaveTextContent('could not be loaded');
            expect(screen.queryByText('All caught up')).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
            expect(mockRetry).toHaveBeenCalledTimes(1);
        });
    });

    describe('Loading States', () => {
        it('shows loading spinner in mobile view during initial load', () => {
            setViewportWidth(1279);
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: true });

            const { container } = render(<LineItemsToReviewPage />);

            expect(screen.queryByRole('table')).not.toBeInTheDocument();
            expect(container.querySelector('.animate-spin')).toBeInTheDocument();
        });

        it('shows loading spinner in desktop table during initial load', () => {
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: true });

            render(<LineItemsToReviewPage />);

            expect(screen.getByRole('table').querySelector('.animate-spin')).toBeInTheDocument();
        });

        it('replaces loading spinner with data after load completes', () => {
            // Start with loading state
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: true });
            const { container, rerender } = render(<LineItemsToReviewPage />);

            // Verify spinner is present
            const spinner = container.querySelector('.animate-spin');
            expect(spinner).toBeInTheDocument();

            // Update to loaded state with data
            mockUseLineItems.mockReturnValue({ lineItems: mockLineItems, isPending: false });
            rerender(<LineItemsToReviewPage />);

            // Verify data is displayed
            expect(screen.getByTestId('line-item-1')).toBeInTheDocument();
            expect(screen.getByTestId('line-item-2')).toBeInTheDocument();
        });

        it('shows "No line items to review" message when loaded with no data', () => {
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });

            render(<LineItemsToReviewPage />);

            expect(screen.getByText('All caught up')).toBeInTheDocument();
        });
    });
});
