import { act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { useLineItems, useLineItemsDispatch } from '../../contexts/LineItemsContext';
import defaultNameCleanup from '../../utils/stringHelpers';
import { mockAxiosInstance, render, screen, waitFor, within } from '../../utils/test-utils';
import CreateEventModal from '../CreateEventModal';

// Mock the string helpers first, before any other mocks or imports
jest.mock('../../utils/stringHelpers', () => ({
    __esModule: true,
    default: jest.fn((str) => str), // just return the string as-is
    formatSuggestionSource: jest.requireActual('../../utils/stringHelpers').formatSuggestionSource,
    transactionText: jest.requireActual('../../utils/stringHelpers').transactionText,
}));

// Mock Sonner toast with all methods
jest.mock('sonner', () => {
    const mockToast = jest.fn();
    return {
        toast: Object.assign(mockToast, {
            success: jest.fn(),
            error: jest.fn(),
            info: jest.fn(),
            warning: jest.fn(),
        }),
    };
});

// Mock the context
jest.mock('../../contexts/LineItemsContext', () => ({
    useLineItems: jest.fn(),
    useLineItemsDispatch: jest.fn(),
}));

// Mock categories data (excluding 'All' which is added by the component itself)
const mockCategoriesData = [
    { id: 'cat_alcohol', name: 'Alcohol' },
    { id: 'cat_dining', name: 'Dining' },
    { id: 'cat_entertainment', name: 'Entertainment' },
    { id: 'cat_groceries', name: 'Groceries' },
    { id: 'cat_hobbies', name: 'Hobbies' },
    { id: 'cat_income', name: 'Income' },
    { id: 'cat_investment', name: 'Investment' },
    { id: 'cat_medical', name: 'Medical' },
    { id: 'cat_rent', name: 'Rent' },
    { id: 'cat_shopping', name: 'Shopping' },
    { id: 'cat_subscription', name: 'Subscription' },
    { id: 'cat_transfer', name: 'Transfer' },
    { id: 'cat_transit', name: 'Transit' },
    { id: 'cat_travel', name: 'Travel' },
];

// Mock the useEvaluateEventHints and useCategories hooks
const mockUseEvaluateEventHints = jest.fn();
const mockUseCategories = jest.fn(() => ({
    data: mockCategoriesData,
    isLoading: false,
    isError: false,
}));
jest.mock('../../hooks/useApi', () => ({
    ...jest.requireActual('../../hooks/useApi'),
    useEvaluateEventHints: (...args: unknown[]) => mockUseEvaluateEventHints(...args),
    useCategories: () => mockUseCategories(),
}));

const mockUseLineItems = useLineItems as jest.MockedFunction<typeof useLineItems>;
const mockUseLineItemsDispatch = useLineItemsDispatch as jest.MockedFunction<typeof useLineItemsDispatch>;

const mockLineItems = [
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
        isSelected: true,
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

const mockDispatch = jest.fn();

const mockDefaultNameCleanup = defaultNameCleanup as jest.MockedFunction<typeof defaultNameCleanup>;

describe('CreateEventModal', () => {
    const mockOnHide = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        mockUseLineItems.mockReturnValue({ lineItems: mockLineItems, isPending: false });
        mockUseLineItemsDispatch.mockReturnValue(mockDispatch);
        // Default: no prefill suggestion from event hints
        mockUseEvaluateEventHints.mockReturnValue({ data: null, isLoading: false, isError: false });
        mockDefaultNameCleanup.mockImplementation((str) => str);
        mockAxiosInstance.post.mockResolvedValue({ data: { name: 'Test Event', success: true } });
        mockAxiosInstance.get.mockImplementation(async url => ({ data: { data: String(url).includes('api/line_items') ? mockLineItems : [] } }));
    });

    it('Stripe prefill explains the category and submits only after explicit confirmation', async () => {
        mockUseLineItems.mockReturnValue({ lineItems: [mockLineItems[0]], isPending: false });
        mockUseEvaluateEventHints.mockReturnValue({ data: {
            name: 'Grocery Store', category: 'Groceries', category_id: 'cat_groceries',
            source: 'stripe_personal_finance', matched_hint_id: null, matched_hint_name: null,
            source_metadata: { detailed_label: 'groceries', confidence_level: 'high' },
        }, isLoading: false, isError: false });
        render(<CreateEventModal show={true} onHide={mockOnHide} />);
        expect(screen.getByRole('combobox', { name: /category/i })).toHaveAccessibleDescription('Suggested: Groceries · Stripe: Groceries');
        expect(screen.getByLabelText('Event Name')).toHaveValue('Grocery Store');
        expect(screen.getByRole('combobox', { name: /category/i })).toHaveTextContent('Groceries');
        expect(mockAxiosInstance.post).not.toHaveBeenCalled();
        await userEvent.clear(screen.getByLabelText('Event Name'));
        await userEvent.type(screen.getByLabelText('Event Name'), 'My groceries');
        await userEvent.click(screen.getByRole('combobox', { name: /category/i }));
        await userEvent.click(screen.getByRole('option', { name: 'Dining' }));
        await userEvent.click(screen.getByRole('button', { name: /create event/i }));
        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', expect.objectContaining({
            name: 'My groceries', category: 'Dining', line_items: ['1'],
        })));
    });

    it('background refetch preserves edited fields and the original explanation', async () => {
        mockUseEvaluateEventHints.mockReturnValue({ data: {
            name: 'Store', category: 'Entertainment', source: 'stripe_personal_finance',
            source_metadata: { detailed_label: 'video_games' },
        }, isLoading: false, isError: false });
        const { rerender } = render(<CreateEventModal show={true} onHide={mockOnHide} />);
        await userEvent.clear(screen.getByLabelText('Event Name'));
        await userEvent.type(screen.getByLabelText('Event Name'), 'Edited name');
        await userEvent.click(screen.getByRole('combobox', { name: /category/i }));
        await userEvent.click(screen.getByRole('option', { name: 'Dining' }));
        mockUseEvaluateEventHints.mockReturnValue({ data: {
            name: 'Changed hint', category: 'Rent', source: 'event_hint', matched_hint_name: 'New rule',
        }, isLoading: false, isError: false });
        rerender(<CreateEventModal show={true} onHide={mockOnHide} />);
        expect(screen.getByLabelText('Event Name')).toHaveValue('Edited name');
        expect(screen.getByRole('combobox', { name: /category/i })).toHaveTextContent('Dining');
        expect(screen.getByRole('combobox', { name: /category/i })).toHaveAccessibleDescription('Suggested: Entertainment · Stripe: Video games');
    });

    it('group Stripe prefill explains the shared category and submits every selected item as one event', async () => {
        mockUseEvaluateEventHints.mockReturnValue({ data: {
            name: 'Test Store 1', category: 'Rent', category_id: 'cat_rent',
            source: 'stripe_personal_finance', matched_hint_id: null, matched_hint_name: null,
            source_metadata: {
                mapping_version: 1, selected_count: 2, confidence_level: 'high',
                labels: [
                    { primary_label: 'rent_and_utilities', detailed_label: 'internet_and_cable' },
                    { primary_label: 'rent_and_utilities', detailed_label: 'rent' },
                ],
            },
        }, isLoading: false, isError: false });
        render(<CreateEventModal show={true} onHide={mockOnHide} />);
        expect(mockUseEvaluateEventHints).toHaveBeenCalledWith(['1', '2'], true);
        expect(screen.getByRole('combobox', { name: /category/i }))
            .toHaveAccessibleDescription('Suggested: Rent · Stripe: all 2 transactions');
        expect(screen.getByLabelText('Event Name')).toHaveValue('Test Store 1');
        await userEvent.clear(screen.getByLabelText('Event Name'));
        await userEvent.type(screen.getByLabelText('Event Name'), 'November housing');
        await userEvent.click(screen.getByRole('button', { name: /create event/i }));
        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/events', expect.objectContaining({
            name: 'November housing', category: 'Rent', line_items: ['1', '2'],
        })));
    });

    it('changing the selection replaces a group prefill with the new selection\'s result', async () => {
        mockUseEvaluateEventHints.mockReturnValue({ data: {
            name: 'Test Store 1', category: 'Dining', source: 'stripe_personal_finance',
            source_metadata: { selected_count: 2 },
        }, isLoading: false, isError: false });
        const { rerender } = render(<CreateEventModal show={true} onHide={mockOnHide} />);
        await userEvent.type(screen.getByLabelText('Event Name'), ' edited');
        mockUseLineItems.mockReturnValue({
            lineItems: mockLineItems.map(item => ({ ...item, isSelected: item.id !== '2' })), isPending: false,
        });
        mockUseEvaluateEventHints.mockReturnValue({ data: null, isLoading: false, isError: false });
        rerender(<CreateEventModal show={true} onHide={mockOnHide} />);
        expect(mockUseEvaluateEventHints).toHaveBeenLastCalledWith(['1', '3'], true);
        expect(screen.getByLabelText('Event Name')).toHaveValue('Test transaction 1');
        expect(screen.getByRole('combobox', { name: /category/i })).not.toHaveAccessibleDescription();
        expect(screen.getByRole('combobox', { name: /category/i })).toHaveTextContent('Select a category');
    });

    describe('Rendering', () => {
        it('modal is rendered when show is true', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText('New Event Details')).toBeInTheDocument();
        });

        it('modal is not rendered when show is false', () => {
            render(<CreateEventModal show={false} onHide={mockOnHide} />);

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('all form fields are rendered', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByText('Event Name')).toBeInTheDocument();
            expect(screen.getByText('Category')).toBeInTheDocument();
            expect(screen.getByText('Tags')).toBeInTheDocument();
            expect(screen.getByText('Override Date (optional)')).toBeInTheDocument();
            expect(screen.getByText('Same purchase recorded twice')).toBeInTheDocument();
        });

        it('form content flexes and scrolls inside the modal', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByLabelText('Override Date (optional)').closest('.overflow-y-auto')).toHaveClass('min-h-0', 'flex-1');
        });

        it('all category options are rendered', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);

            // Categories are loaded from API (no 'All' option - that's only for filtering)
            const options = [
                'Alcohol', 'Dining', 'Entertainment', 'Groceries',
                'Hobbies', 'Income', 'Investment', 'Medical', 'Rent', 'Shopping',
                'Subscription', 'Transfer', 'Transit', 'Travel'
            ];

            await waitFor(() => {
                options.forEach(option => {
                    expect(screen.getByRole('option', { name: option })).toBeInTheDocument();
                });
            });
        });

        it('action buttons are rendered', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });

        it('total amount from selected line items is displayed', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByText('Total:')).toBeInTheDocument();
            expect(screen.getByText('$150.00')).toBeInTheDocument();
        });
    });

    describe('Form Interactions', () => {
        it('typing in name field is allowed', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const nameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            fireEvent.change(nameInput, { target: { value: 'Test Event Name' } });

            expect(nameInput).toHaveValue('Test Event Name');
        });

        it('selecting category is allowed', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            expect(categorySelect).toHaveTextContent('Dining');
        });

        it('setting date is allowed', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const dateInput = screen.getByLabelText('Override Date (optional)');
            fireEvent.change(dateInput, { target: { value: '2024-01-15' } });

            expect(dateInput).toHaveValue('2024-01-15');
        });

        it('toggling duplicate transaction checkbox is allowed', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const checkbox = screen.getByRole('checkbox');
            await userEvent.click(checkbox);

            expect(checkbox).toBeChecked();
        });

        it('total is updated when duplicate transaction is checked', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Initial total should be $150.00 (50 + 100)
            expect(screen.getByText('Total:')).toBeInTheDocument();
            expect(screen.getByText('$150.00')).toBeInTheDocument();

            const checkbox = screen.getByRole('checkbox');
            await userEvent.click(checkbox);

            // Total should be $50 (first line item only, matching server behavior)
            expect(screen.getByText('Total:')).toBeInTheDocument();
            expect(screen.getByText('$50.00')).toBeInTheDocument();
        });
    });

    describe('Tag Management', () => {
        beforeEach(() => {
            jest.spyOn(require('@/hooks/useApi'), 'useTags').mockReturnValue({
                data: [],
                isLoading: false,
                isError: false
            });
        });

        it('tags can be added by pressing Enter', async () => {
            mockDefaultNameCleanup.mockImplementation((str) => str);
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'important' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            // Look for the tag badge specifically
            await waitFor(() => {
                expect(screen.getByText('important')).toBeInTheDocument();
            });
            expect(tagInput).toHaveValue('');
        });

        it('empty tags are not added', async () => {
            mockDefaultNameCleanup.mockImplementation((str) => str);
            const { container } = render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Count tags before
            const tagBadgesBefore = container.querySelectorAll('.badge.bg-primary');
            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');
            fireEvent.keyDown(tagInput, { key: 'Enter' });
            // Count tags after
            const tagBadgesAfter = container.querySelectorAll('.badge.bg-primary');
            expect(tagBadgesAfter.length).toBe(tagBadgesBefore.length);
        });

        it('tags can be removed by clicking X', async () => {
            mockDefaultNameCleanup.mockImplementation((str) => str);
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'important' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('important')).toBeInTheDocument();
            });

            const removeButton = screen.getByText('×');
            await act(async () => {
                fireEvent.click(removeButton);
            });

            await waitFor(() => {
                expect(screen.queryByText('important')).not.toBeInTheDocument();
            });
        });

        it('whitespace is trimmed from tags', async () => {
            mockDefaultNameCleanup.mockImplementation((str) => str);
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: '  important tag  ' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('important tag')).toBeInTheDocument();
            });
        });
    });

    describe('Form Validation', () => {
        it('submit button is disabled when name is empty', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const submitButton = screen.getByRole('button', { name: /create event/i });
            expect(submitButton).toBeDisabled();
        });

        it('submit button is disabled when category is "All"', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const nameInput = screen.getAllByDisplayValue('')[0]; // First input is name
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const submitButton = screen.getByRole('button', { name: /create event/i });
            expect(submitButton).toBeDisabled();
        });

        it('submit button is enabled when form is valid', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const nameInput = screen.getAllByDisplayValue('')[0]; // First input is name
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            const submitButton = screen.getByRole('button', { name: /create event/i });
            expect(submitButton).not.toBeDisabled();
        });
    });

    describe('Category Loading and Error States', () => {
        it('spinner is shown when categories are loading', async () => {
            mockUseCategories.mockReturnValue({
                data: [],
                isLoading: true,
                isError: false,
            });

            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Spinner should be visible (using document.body since dialog renders in a portal)
            expect(document.body.querySelector('.animate-spin')).toBeInTheDocument();
            // Form fields should not be present when loading
            expect(screen.queryByRole('combobox', { name: /category/i })).not.toBeInTheDocument();
            expect(screen.queryByText('Event Name')).not.toBeInTheDocument();
        });

        it('error message is shown when categories fail to load', async () => {
            mockUseCategories.mockReturnValue({
                data: [],
                isLoading: false,
                isError: true,
            });

            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByText('Internal Error: Failed to load categories. Please try again later.')).toBeInTheDocument();
        });

        it('category select is enabled after successful load', async () => {
            mockUseCategories.mockReturnValue({
                data: mockCategoriesData,
                isLoading: false,
                isError: false,
            });

            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            expect(categorySelect).not.toBeDisabled();
        });
    });

    describe('Prefill Logic', () => {
        it('form is prefilled when prefill suggestion is available', async () => {
            // Mock the hook to return a suggestion
            mockUseEvaluateEventHints.mockReturnValue({
                data: { name: 'Suggested Name', category: 'Dining' },
                isLoading: false,
                isError: false
            });

            // Render directly with show=true - form should be prefilled with suggestions
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            await waitFor(() => {
                expect(screen.getByDisplayValue('Suggested Name')).toBeInTheDocument();
            });
            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            expect(categorySelect).toHaveTextContent('Dining');
        });

        it('cleaned description is used when no prefill suggestion', async () => {
            // Mock the hook to return no suggestion
            mockUseEvaluateEventHints.mockReturnValue({
                data: null,
                isLoading: false,
                isError: false
            });
            mockDefaultNameCleanup.mockReturnValue('Cleaned Description');

            // First render with show=false to trigger prefill
            const { rerender } = render(<CreateEventModal show={false} onHide={mockOnHide} />);

            // Then render with show=true
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByDisplayValue('Cleaned Description')).toBeInTheDocument();
        });

        it('form is cleared when no line items are selected', async () => {
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });

            // First render with show=false to trigger prefill
            const { rerender } = render(<CreateEventModal show={false} onHide={mockOnHide} />);

            // Then render with show=true
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getAllByDisplayValue('')[0]).toBeInTheDocument(); // Name input
            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            expect(categorySelect).toHaveTextContent('Select a category'); // Category select placeholder
        });

        it('spinner is shown while hints load, then form is prefilled', async () => {
            // Mock the hook to return loading state initially
            mockUseEvaluateEventHints.mockReturnValue({
                data: null,
                isLoading: true,
                isError: false
            });
            mockDefaultNameCleanup.mockReturnValue('Cleaned Description');

            // Render with show=true - should show loading state (spinner, no form)
            const { rerender } = render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Spinner should be visible (using document.body since dialog renders in a portal)
            expect(document.body.querySelector('.animate-spin')).toBeInTheDocument();
            // Form fields should not be present when loading hints
            expect(screen.queryByText('Event Name')).not.toBeInTheDocument();
            expect(screen.queryByRole('combobox', { name: /category/i })).not.toBeInTheDocument();

            // Now simulate loading complete with a suggestion
            mockUseEvaluateEventHints.mockReturnValue({
                data: { name: 'Suggested Name', category: 'Dining' },
                isLoading: false,
                isError: false
            });

            // Re-render - key changes because isLoadingHints changed, causing remount with prefilled values
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            await waitFor(() => {
                expect(screen.getByDisplayValue('Suggested Name')).toBeInTheDocument();
            });

            // After loading completes, form should be fully interactive
            const nameInputAfterLoad = screen.getByDisplayValue('Suggested Name');
            expect(nameInputAfterLoad).not.toBeDisabled();
        });

        it('error toast is shown when hints fail to load', async () => {
            const { toast } = require('sonner');

            // Mock the hook to return error state
            mockUseEvaluateEventHints.mockReturnValue({
                data: null,
                isLoading: false,
                isError: true
            });
            mockDefaultNameCleanup.mockReturnValue('Fallback Description');

            // First render with show=false to trigger prefill logic
            const { rerender } = render(<CreateEventModal show={false} onHide={mockOnHide} />);

            // Then render with show=true
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Should show error toast
            await waitFor(() => {
                expect(toast.error).toHaveBeenCalledWith('Error', {
                    description: 'Failed to load event hints. Using default name.',
                    duration: 3500,
                });
            });

            // Should still prefill with fallback
            expect(screen.getByDisplayValue('Fallback Description')).toBeInTheDocument();
        });

        it('fallback name is used when hints error', async () => {
            // Mock the hook to return error state
            mockUseEvaluateEventHints.mockReturnValue({
                data: null,
                isLoading: false,
                isError: true
            });
            mockDefaultNameCleanup.mockReturnValue('Fallback From Description');

            // First render with show=false to trigger prefill logic
            const { rerender } = render(<CreateEventModal show={false} onHide={mockOnHide} />);

            // Then render with show=true
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Should use the cleaned description as fallback
            await waitFor(() => {
                expect(screen.getByDisplayValue('Fallback From Description')).toBeInTheDocument();
            });
        });
    });

    describe('Event Creation', () => {
        beforeEach(() => {
            jest.spyOn(require('@/hooks/useApi'), 'useTags').mockReturnValue({
                data: [],
                isLoading: false,
                isError: false
            });
        });

        it('event is created successfully', async () => {
            mockDefaultNameCleanup.mockImplementation((str) => str);
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Fill out form - use placeholder to find name input since it may be prefilled
            const nameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            const dateInput = screen.getByLabelText('Override Date (optional)');
            fireEvent.change(dateInput, { target: { value: '2024-01-15' } });

            // Add a tag
            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');
            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'important' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            // Wait for tag to be added
            await waitFor(() => {
                expect(screen.getByText('important')).toBeInTheDocument();
            });

            // Submit form
            const submitButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(submitButton);

            await waitFor(() => {
                expect(mockAxiosInstance.post).toHaveBeenCalledWith(
                    expect.stringContaining('api/events'),
                    {
                        name: 'Test Event',
                        category: 'Dining',
                        date: '2024-01-15',
                        line_items: ['1', '2'],
                        is_duplicate_transaction: false,
                        tags: ['important']
                    }
                );
            });
        });

        it('modal closes immediately when creation starts so optimistic line item clearing cannot empty it first', async () => {
            let resolveCreateEvent: (value: { data: { name: string; success: boolean } }) => void;
            mockAxiosInstance.post.mockReturnValue(new Promise(resolve => {
                resolveCreateEvent = resolve;
            }));

            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            fireEvent.change(screen.getByPlaceholderText('Enter a descriptive name for this event'), {
                target: { value: 'Test Event' },
            });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            await userEvent.click(screen.getByRole('button', { name: /create event/i }));

            expect(mockOnHide).toHaveBeenCalled();

            await act(async () => {
                resolveCreateEvent({ data: { name: 'Test Event', success: true } });
            });
        });

        it('duplicate transaction is handled in event creation', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Fill out form
            const nameInput = screen.getAllByDisplayValue('')[0]; // First input is name
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            // Check duplicate transaction
            const checkbox = screen.getByRole('checkbox');
            await userEvent.click(checkbox);

            // Submit form
            const submitButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(submitButton);

            await waitFor(() => {
                expect(mockAxiosInstance.post).toHaveBeenCalledWith(
                    expect.stringContaining('api/events'),
                    expect.objectContaining({
                        is_duplicate_transaction: true
                    })
                );
            });
        });

        it('toast is shown after successful event creation', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Fill out form
            const nameInput = screen.getAllByDisplayValue('')[0]; // First input is name
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            // Submit form
            const submitButton = screen.getByRole('button', { name: /create event/i });
            await userEvent.click(submitButton);

            await waitFor(() => {
                const { toast } = require('sonner');
                expect(toast.success).toHaveBeenCalledWith('Created Event', {
                    description: 'Test Event',
                    duration: 3500,
                });
            });
        });

        it('API error is handled gracefully', async () => {
            const { toast } = require('sonner');
            mockAxiosInstance.post.mockRejectedValue(new Error('API Error'));

            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const nameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            await userEvent.click(screen.getByRole('button', { name: /create event/i }));

            await waitFor(() => {
                expect(toast.error).toHaveBeenCalledWith("Error", {
                    description: "API Error",
                    duration: 3500,
                });
            });
        });
    });

    describe('Modal Closing', () => {
        it('onHide is called when close button is clicked', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const closeButton = screen.getByRole('button', { name: /close/i });
            await userEvent.click(closeButton);

            expect(mockOnHide).toHaveBeenCalled();
        });

        it('onHide is called when cancel button is clicked', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const cancelButton = screen.getByRole('button', { name: /cancel/i });
            await userEvent.click(cancelButton);

            expect(mockOnHide).toHaveBeenCalled();
        });

        it('form is reset when modal is closed', async () => {
            const { rerender } = render(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Fill out form
            const nameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            fireEvent.change(nameInput, { target: { value: 'Test Event' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            const dateInput = screen.getByLabelText('Override Date (optional)');
            fireEvent.change(dateInput, { target: { value: '2024-01-15' } });

            // Add a tag
            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');
            fireEvent.change(tagInput, { target: { value: 'important' } });
            fireEvent.keyDown(tagInput, { key: 'Enter' });

            await waitFor(() => {
                expect(screen.getByText('important')).toBeInTheDocument();
            });

            // Close and reopen modal using the same instance
            rerender(<CreateEventModal show={false} onHide={mockOnHide} />);
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Form should be reset - name gets prefilled from line item, but other fields reset
            const categorySelectReset = screen.getByRole('combobox', { name: /category/i });
            expect(categorySelectReset).toBeInTheDocument();
            // Tag should be cleared since component remounts with fresh state
            expect(screen.queryByText('important')).not.toBeInTheDocument();
        });
    });

    describe('Accessibility', () => {
        it('proper modal structure is present', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText('New Event Details')).toBeInTheDocument();
        });

        it('proper form labels are present', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByText('Event Name')).toBeInTheDocument();
            expect(screen.getByText('Category')).toBeInTheDocument();
            expect(screen.getByText('Tags')).toBeInTheDocument();
            expect(screen.getByText('Override Date (optional)')).toBeInTheDocument();
            expect(screen.getByText('Same purchase recorded twice')).toBeInTheDocument();
        });

        it('proper button labels are present', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeInTheDocument();
        });
    });

    describe('Form State Management', () => {
        it('form fields are updated on user input', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const nameInput = screen.getAllByDisplayValue('')[0]; // First input is name
            const dateInput = screen.getByLabelText('Override Date (optional)');

            fireEvent.change(nameInput, { target: { value: 'new@example.com' } });
            fireEvent.change(dateInput, { target: { value: '2024-01-15' } });

            expect(nameInput).toHaveValue('new@example.com');
            expect(dateInput).toHaveValue('2024-01-15');
        });

        it('form fields are cleared after successful submission and modal reopen', async () => {
            mockAxiosInstance.post.mockResolvedValueOnce({ data: { name: 'Test Event', success: true } });

            const { rerender } = render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const nameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            const dateInput = screen.getByLabelText('Override Date (optional)');
            const submitButton = screen.getByRole('button', { name: /create event/i });

            fireEvent.change(nameInput, { target: { value: 'Test Event' } });
            fireEvent.change(dateInput, { target: { value: '2024-01-15' } });

            const categorySelect = screen.getByRole('combobox', { name: /category/i });
            await userEvent.click(categorySelect);
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            await act(async () => {
                await userEvent.click(submitButton);
            });

            // Verify onHide was called after successful submission
            await waitFor(() => {
                expect(mockOnHide).toHaveBeenCalled();
            });

            // Simulate line items being removed (as dispatch would do) and modal reopening
            mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });
            rerender(<CreateEventModal show={false} onHide={mockOnHide} />);
            rerender(<CreateEventModal show={true} onHide={mockOnHide} />);

            // Form fields should be cleared (no line items = no prefill)
            const freshNameInput = screen.getByPlaceholderText('Enter a descriptive name for this event');
            const freshDateInput = screen.getByLabelText('Override Date (optional)');
            expect(freshNameInput).toHaveValue('');
            expect(freshDateInput).toHaveValue('');
        });
    });

    describe('Tag Autocomplete', () => {
        const mockTags = [
            { id: 'tag_1', name: 'vacation' },
            { id: 'tag_2', name: 'groceries' },
            { id: 'tag_3', name: 'birthday' }
        ];

        beforeEach(() => {
            jest.spyOn(require('@/hooks/useApi'), 'useTags').mockReturnValue({
                data: mockTags,
                isLoading: false,
                isError: false
            });
        });

        it('autocomplete suggestions are shown when typing', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vac' } });
                fireEvent.focus(tagInput);
            });

            await waitFor(() => {
                expect(screen.getByText('vacation')).toBeInTheDocument();
            });
        });

        it('existing tag is added from autocomplete on selection', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.focus(tagInput);
            });

            await waitFor(() => {
                expect(screen.getByText('vacation')).toBeInTheDocument();
            });

            await act(async () => {
                fireEvent.click(screen.getByText('vacation'));
            });

            await waitFor(() => {
                expect(screen.getByText('×')).toBeInTheDocument();
            });
        });

        it('new tag is created when pressing Enter with non-existing tag', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'newtag' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('newtag')).toBeInTheDocument();
            });
        });

        it('input is cleared after adding tag', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(tagInput).toHaveValue('');
            });
        });

        it('selected tag is removed from autocomplete suggestions', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('vacation')).toBeInTheDocument();
            });

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'v' } });
                fireEvent.focus(tagInput);
            });

            await waitFor(() => {
                expect(screen.queryByRole('option', { name: 'vacation' })).not.toBeInTheDocument();
            });
        });

        it('duplicate tags are prevented from being added', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('vacation')).toBeInTheDocument();
            });

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            const vacationTags = screen.getAllByText('vacation');
            expect(vacationTags).toHaveLength(1);
        });

        it('tag is removed when clicking X button', async () => {
            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'vacation' } });
                fireEvent.keyDown(tagInput, { key: 'Enter', code: 'Enter' });
            });

            await waitFor(() => {
                expect(screen.getByText('vacation')).toBeInTheDocument();
            });

            const removeButton = screen.getByText('×');
            await act(async () => {
                fireEvent.click(removeButton);
            });

            await waitFor(() => {
                expect(screen.queryByText('vacation')).not.toBeInTheDocument();
            });
        });

        it('loading state is handled correctly', async () => {
            jest.spyOn(require('@/hooks/useApi'), 'useTags').mockReturnValue({
                data: undefined,
                isLoading: true,
                isError: false
            });

            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');
            expect(tagInput).toBeInTheDocument();
        });

        it('error state is handled gracefully', async () => {
            jest.spyOn(require('@/hooks/useApi'), 'useTags').mockReturnValue({
                data: undefined,
                isLoading: false,
                isError: true
            });

            await act(async () => {
                render(<CreateEventModal show={true} onHide={mockOnHide} />);
            });

            const tagInput = screen.getByPlaceholderText('Type a tag and press Enter to add');

            await act(async () => {
                fireEvent.change(tagInput, { target: { value: 'test' } });
            });

            expect(screen.queryByRole('option')).not.toBeInTheDocument();
        });
    });

    describe('Selected transactions and missing fields', () => {
        it('the selected transactions are listed with their dates and amounts', () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            const items = within(screen.getByRole('list', { name: 'Selected transactions' })).getAllByRole('listitem');
            expect(items.map(item => item.textContent)).toEqual([
                'Test transaction 1Jan 1, 2022 · $50.00',
                'Test transaction 2Jan 1, 2022 · $100.00',
            ]);
        });

        it('the create button says what is still missing', async () => {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);

            await userEvent.clear(screen.getByLabelText('Event Name'));
            expect(screen.getByText('Add an event name')).toBeInTheDocument();
            await userEvent.type(screen.getByLabelText('Event Name'), 'Dinner');
            expect(screen.getByText('Choose a category')).toBeInTheDocument();
            await userEvent.click(screen.getByRole('combobox', { name: /category/i }));
            await userEvent.click(screen.getByRole('option', { name: 'Dining' }));

            expect(screen.queryByText('Choose a category')).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: /create event/i })).toBeEnabled();
        });
    });

    describe('Rule offer', () => {
        const bankLineItem = { ...mockLineItems[0], source: 'stripe_api', responsible_party: 'Whole Foods', description: 'WHOLEFDS #123' };
        const stripePrefill = {
            name: 'Whole Foods', category: 'Groceries', category_id: 'cat_groceries',
            source: 'stripe_personal_finance', matched_hint_id: null, matched_hint_name: null, source_metadata: null,
        };

        async function createEventInCategory(category: string) {
            render(<CreateEventModal show={true} onHide={mockOnHide} />);
            await userEvent.click(screen.getByRole('combobox', { name: /category/i }));
            await userEvent.click(screen.getByRole('option', { name: category }));
            await userEvent.click(screen.getByRole('button', { name: /create event/i }));
            const { toast } = require('sonner');
            await waitFor(() => expect(toast.success).toHaveBeenCalled());
            return toast.success.mock.calls[0];
        }

        it('correcting the suggestion for one bank transaction offers a rule that suggests the same next time', async () => {
            mockAxiosInstance.post.mockResolvedValue({ data: { name: 'Whole Foods', data: {} } });
            mockUseLineItems.mockReturnValue({ lineItems: [{ ...bankLineItem, isSelected: true }], isPending: false });
            mockUseEvaluateEventHints.mockReturnValue({ data: stripePrefill, isLoading: false, isError: false });

            const [title, options] = await createEventInCategory('Dining');

            expect(title).toBe('Created Event');
            expect(options.description).toBe('Whole Foods in Dining. Always file Whole Foods this way?');
            expect(options.action.label).toBe('Create rule');
            await act(async () => options.action.onClick());
            expect(mockAxiosInstance.post).toHaveBeenLastCalledWith('api/event-hints', {
                name: 'Whole Foods',
                cel_expression: 'responsible_party == "Whole Foods"',
                prefill_name: 'Whole Foods',
                prefill_category_id: 'cat_dining',
            });
        });

        it('accepting the suggestion unchanged does not offer a rule', async () => {
            mockAxiosInstance.post.mockResolvedValue({ data: { name: 'Whole Foods' } });
            mockUseLineItems.mockReturnValue({ lineItems: [{ ...bankLineItem, isSelected: true }], isPending: false });
            mockUseEvaluateEventHints.mockReturnValue({ data: stripePrefill, isLoading: false, isError: false });

            const [, options] = await createEventInCategory('Groceries');

            expect(options).toEqual({ description: 'Whole Foods', action: undefined, duration: 3500 });
        });

        it('a Venmo payment is not offered a rule because its party is a person', async () => {
            mockAxiosInstance.post.mockResolvedValue({ data: { name: 'Dinner' } });
            mockUseLineItems.mockReturnValue({ lineItems: [{ ...bankLineItem, source: 'venmo_api', responsible_party: 'Priya', isSelected: true }], isPending: false });

            const [, options] = await createEventInCategory('Dining');

            expect(options).toEqual({ description: 'Dinner', action: undefined, duration: 3500 });
        });
    });
});
