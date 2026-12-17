import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';

// Mock axios instance - define mocks inline in the factory to avoid hoisting issues
jest.mock('../../utils/axiosInstance', () => ({
    __esModule: true,
    default: {
        get: jest.fn(),
        post: jest.fn(),
        put: jest.fn(),
        delete: jest.fn(),
    },
}));

// Import the mocked module to get references to the mock functions
import axiosInstance from '../../utils/axiosInstance';
const mockGet = axiosInstance.get as jest.Mock;
const mockPost = axiosInstance.post as jest.Mock;
const mockPut = axiosInstance.put as jest.Mock;
const mockDelete = axiosInstance.delete as jest.Mock;

import {
    queryKeys,
    useAcceptEventSuggestion,
    useCreateEvent,
    useCreateManualTransaction,
    useCreateSplitwiseExpense,
    useDeleteEvent,
    useDeleteManualTransaction,
    useEvaluateEventHints,
    useEvent,
    useEventLineItems,
    useLineItem,
    useEvents,
    useRecentCategoryCounts,
    LINE_ITEM_PAGE_SIZE,
    useLineItemPages,
    usePrefetchPreviousEvents,
    useUnfiledLineItems,
    useLogin,
    useLogout,
    useMonthlyBreakdown,
    usePaymentMethods,
    useRejectEventSuggestion,
    useSplitwiseCurrentUser,
    useSplitwiseFriends,
    useUpdateLineItem,
} from '../useApi';

const createTestQueryClient = () => new QueryClient({
    defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
    },
});

const createWrapper = (queryClient = createTestQueryClient()) => {
    return ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
};

describe('useApi hooks', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.history.replaceState({}, '', '/');
    });

    describe('queryKeys', () => {
        it('events query key includes date range parameters', () => {
            expect(queryKeys.event('event-123')).toEqual(['event', 'event-123']);
            expect(queryKeys.events(1000, 2000)).toEqual(['events', 1000, 2000]);
            expect(queryKeys.events()).toEqual(['events', undefined, undefined]);
        });

        it('lineItems query key includes filter parameters', () => {
            expect(queryKeys.lineItem('line-123')).toEqual(['lineItem', 'line-123']);
            const filters = { paymentMethod: 'cash', search: '', startDate: '', endDate: '' };
            expect(queryKeys.unfiledLineItems()).toEqual(['lineItems', 'unfiled']);
            expect(queryKeys.lineItemPages(filters)).toEqual(['lineItems', 'pages', filters]);
        });

        it('eventLineItems query key includes event ID', () => {
            expect(queryKeys.eventLineItems('event-123')).toEqual(['eventLineItems', 'event-123']);
        });

        it('static endpoint query keys have correct format', () => {
            expect(queryKeys.monthlyBreakdown()).toEqual(['monthlyBreakdown']);
            expect(queryKeys.connectedAccounts()).toEqual(['connectedAccounts']);
            expect(queryKeys.paymentMethods()).toEqual(['paymentMethods']);
            expect(queryKeys.splitwiseFriends()).toEqual(['splitwiseFriends']);
            expect(queryKeys.splitwiseCurrentUser()).toEqual(['splitwiseCurrentUser']);
        });
    });

    describe('useEvents', () => {
        it('events are fetched with date range parameters', async () => {
            const mockEvents = [
                { id: '1', name: 'Event 1', amount: 100, date: 1640995200 },
                { id: '2', name: 'Event 2', amount: 200, date: 1641081600 },
            ];
            mockGet.mockResolvedValue({ data: { data: mockEvents } });

            const { result } = renderHook(() => useEvents(1640000000, 1650000000), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/events', {
                params: { start_time: 1640000000, end_time: 1650000000 },
            });
            expect(result.current.data).toEqual(mockEvents);
        });

        it('events query is disabled when date range is incomplete', () => {
            renderHook(() => useEvents(undefined, 1650000000), { wrapper: createWrapper() });

            expect(mockGet).not.toHaveBeenCalled();
        });

        it('API error sets error state', async () => {
            mockGet.mockRejectedValue(new Error('API Error'));

            const { result } = renderHook(() => useEvents(1640000000, 1650000000), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isError).toBe(true));
            expect(result.current.error).toBeInstanceOf(Error);
        });
    });

    describe('useRecentCategoryCounts', () => {
        it('shares the recent event request and returns stable category frequencies', async () => {
            const recentEvents = [
                { id: 'e1', name: 'Dinner', category: 'Dining', amount: 20, date: Math.floor(Date.now() / 1000), line_items: [], tags: [], is_duplicate_transaction: false },
                { id: 'e2', name: 'Lunch', category: 'Dining', amount: 10, date: Math.floor(Date.now() / 1000), line_items: [], tags: [], is_duplicate_transaction: false },
                { id: 'e3', name: 'Rent', category: 'Housing', amount: 100, date: Math.floor(Date.now() / 1000), line_items: [], tags: [], is_duplicate_transaction: false },
            ];
            mockGet.mockResolvedValue({ data: { data: recentEvents } });
            const queryClient = createTestQueryClient();
            const { result, rerender } = renderHook(() => useRecentCategoryCounts(), { wrapper: createWrapper(queryClient) });

            await waitFor(() => expect(result.current.get('Dining')).toBe(2));
            const counts = result.current;
            rerender();
            expect(result.current).toBe(counts);
            expect(mockGet).toHaveBeenCalledTimes(1);
        });

        it('increments the cached counts when an event is filed', async () => {
            const lineItem = { id: 'line-1' };
            const recentEvent = { id: 'e1', name: 'Dinner', category: 'Dining', amount: 20, date: Math.floor(Date.now() / 1000), line_items: [], tags: [], is_duplicate_transaction: false };
            mockGet.mockResolvedValue({ data: { data: [recentEvent] } });
            mockPost.mockResolvedValue({ data: { data: { ...recentEvent, id: 'e2', category: 'Housing', line_items: ['line-1'] } } });
            const queryClient = createTestQueryClient();
            queryClient.setQueryDefaults(['lineItems'], { gcTime: 60_000 });
            queryClient.setQueryData(queryKeys.unfiledLineItems(), [lineItem]);
            const { result } = renderHook(() => ({ counts: useRecentCategoryCounts(), create: useCreateEvent() }), { wrapper: createWrapper(queryClient) });

            await waitFor(() => expect(result.current.counts.get('Dining')).toBe(1));
            await act(async () => {
                await result.current.create.mutateAsync({ name: 'Rent', category: 'Housing', line_items: ['line-1'] });
            });

            expect(result.current.counts.get('Dining')).toBe(1);
            await waitFor(() => expect(result.current.counts.get('Housing')).toBe(1));
            expect(queryClient.getQueryData(queryKeys.unfiledLineItems())).toEqual([]);
            expect(mockGet).toHaveBeenCalledTimes(1);
        });
    });

    describe('usePrefetchPreviousEvents', () => {
        it('prefetches the supplied previous period when idle', async () => {
            mockGet.mockResolvedValue({ data: { data: [] } });
            renderHook(() => usePrefetchPreviousEvents(10_000, 19_999), { wrapper: createWrapper() });

            await waitFor(() => expect(mockGet).toHaveBeenCalledWith('api/events', expect.objectContaining({
                params: { start_time: 10_000, end_time: 19_999 },
            })));
        });
    });

    describe('useEvent', () => {
        it('fetches a specific event', async () => {
            const mockEvent = { id: 'event-123', name: 'Dinner', amount: 42, date: 1640995200, line_items: [] };
            mockGet.mockResolvedValue({ data: { data: mockEvent } });

            const { result } = renderHook(() => useEvent('event-123'), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/events/event-123');
            expect(result.current.data).toEqual(mockEvent);
        });

        it('does not fetch when eventId is empty', () => {
            renderHook(() => useEvent(''), { wrapper: createWrapper() });

            expect(mockGet).not.toHaveBeenCalled();
        });
    });

    describe('useLineItem', () => {
        it('fetches a specific line item', async () => {
            const mockLineItem = { id: 'line-123', description: 'Coffee', amount: 4.5 };
            mockGet.mockResolvedValue({ data: { data: mockLineItem } });

            const { result } = renderHook(() => useLineItem('line-123'), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/line_items/line-123');
            expect(result.current.data).toEqual(mockLineItem);
        });

        it('does not fetch when lineItemId is empty', () => {
            renderHook(() => useLineItem(''), { wrapper: createWrapper() });

            expect(mockGet).not.toHaveBeenCalled();
        });
    });

    describe('useUnfiledLineItems', () => {
        it('only line items waiting to be filed are fetched', async () => {
            const mockLineItems = [{ id: '1', description: 'Item 1', amount: 50 }];
            mockGet.mockResolvedValue({ data: { data: mockLineItems } });

            const { result } = renderHook(() => useUnfiledLineItems(), { wrapper: createWrapper() });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));
            expect(mockGet).toHaveBeenCalledWith('api/line_items', { params: { only_line_items_to_review: true } });
            expect(result.current.data).toEqual(mockLineItems);
        });

        it('a successful filing removes only the confirmed rows without another request', async () => {
            const queryClient = createTestQueryClient();
            queryClient.setQueryDefaults(['lineItems'], { gcTime: 60_000 });
            queryClient.setQueryData(queryKeys.unfiledLineItems(), [{ id: 'line-1' }, { id: 'line-2' }, { id: 'line-3' }]);
            const event = { id: 'e1', name: 'Dinner', category: 'Dining', line_items: ['line-1', 'line-3'] };
            mockPost.mockResolvedValue({ data: { data: event } });
            const { result } = renderHook(() => useCreateEvent(), { wrapper: createWrapper(queryClient) });

            await act(async () => { await result.current.mutateAsync(event); });

            expect(queryClient.getQueryData(queryKeys.unfiledLineItems())).toEqual([{ id: 'line-2' }]);
            expect(mockGet).not.toHaveBeenCalled();
        });
    });

    describe('useLineItemPages', () => {
        const noFilters = { paymentMethod: 'All', search: '', startDate: '', endDate: '' };

        it('the first page is fetched with no filters when none are set', async () => {
            mockGet.mockResolvedValue({ data: { data: [] } });

            const { result } = renderHook(() => useLineItemPages(noFilters), { wrapper: createWrapper() });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));
            expect(mockGet).toHaveBeenCalledWith('api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE } });
            expect(result.current.hasNextPage).toBe(false);
        });

        it('filters are sent to the server', async () => {
            mockGet.mockResolvedValue({ data: { data: [] } });
            const filters = { paymentMethod: 'Chase', search: 'coffee', startDate: '2024-01-01', endDate: '2024-01-31' };

            const { result } = renderHook(() => useLineItemPages(filters), { wrapper: createWrapper() });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));
            expect(mockGet).toHaveBeenCalledWith('api/line_items', {
                params: { limit: LINE_ITEM_PAGE_SIZE, payment_method: 'Chase', search: 'coffee', start_date: '2024-01-01', end_date: '2024-01-31' },
            });
        });

        it('a full page means there is another, fetched from where the last one ended', async () => {
            const page = (start: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: `li-${start + i}` }));
            mockGet
                .mockResolvedValueOnce({ data: { data: page(0, LINE_ITEM_PAGE_SIZE) } })
                .mockResolvedValueOnce({ data: { data: page(LINE_ITEM_PAGE_SIZE, 3) } });

            const { result } = renderHook(() => useLineItemPages(noFilters), { wrapper: createWrapper() });
            await waitFor(() => expect(result.current.hasNextPage).toBe(true));
            await act(async () => { await result.current.fetchNextPage(); });

            expect(mockGet).toHaveBeenLastCalledWith('api/line_items', { params: { limit: LINE_ITEM_PAGE_SIZE, offset: LINE_ITEM_PAGE_SIZE } });
            await waitFor(() => expect(result.current.data?.pages.flat()).toHaveLength(LINE_ITEM_PAGE_SIZE + 3));
            expect(result.current.hasNextPage).toBe(false);
        });
    });

    describe('useEventLineItems', () => {
        it('fetches line items for a specific event', async () => {
            const mockLineItems = [{ id: '1', description: 'Event Line Item', amount: 25 }];
            mockGet.mockResolvedValue({ data: { data: mockLineItems } });

            const { result } = renderHook(() => useEventLineItems('event-123'), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/events/event-123/line_items_for_event');
            expect(result.current.data).toEqual(mockLineItems);
        });

        it('does not fetch when eventId is empty', () => {
            renderHook(() => useEventLineItems(''), { wrapper: createWrapper() });

            expect(mockGet).not.toHaveBeenCalled();
        });
    });

    describe('useMonthlyBreakdown', () => {
        it('fetches monthly breakdown data', async () => {
            const mockData = {
                Dining: [{ amount: 100, date: '2024-01' }],
                Groceries: [{ amount: 200, date: '2024-01' }],
            };
            mockGet.mockResolvedValue({ data: { data: mockData } });

            const { result } = renderHook(() => useMonthlyBreakdown(), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/monthly_breakdown');
            expect(result.current.data).toEqual(mockData);
        });
    });

    describe('usePaymentMethods', () => {
        it('fetches payment methods', async () => {
            const mockMethods = [
                { id: 'pm_1', name: 'Bank of America Credit Card', type: 'credit', is_active: true },
                { id: 'pm_2', name: 'cash', type: 'cash', is_active: true },
                { id: 'pm_3', name: 'Chase Debit Card', type: 'debit', is_active: true },
            ];
            mockGet.mockResolvedValue({ data: { data: mockMethods } });

            const { result } = renderHook(() => usePaymentMethods(), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/payment_methods');
            expect(result.current.data).toEqual(mockMethods);
        });

        it('returns empty array when response data is empty', async () => {
            mockGet.mockResolvedValue({ data: { data: [] } });

            const { result } = renderHook(() => usePaymentMethods(), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(result.current.data).toEqual([]);
        });
    });

    describe('useSplitwiseFriends', () => {
        it('fetches Splitwise friends', async () => {
            const mockFriends = [{ id: 1, name: 'Alice Smith' }];
            mockGet.mockResolvedValue({ data: { data: mockFriends } });

            const { result } = renderHook(() => useSplitwiseFriends(), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/splitwise/friends');
            expect(result.current.data).toEqual(mockFriends);
        });
    });

    describe('useSplitwiseCurrentUser', () => {
        it('fetches the current Splitwise user', async () => {
            mockGet.mockResolvedValue({ data: { data: { id: 99 } } });

            const { result } = renderHook(() => useSplitwiseCurrentUser(), {
                wrapper: createWrapper(),
            });

            await waitFor(() => expect(result.current.isSuccess).toBe(true));

            expect(mockGet).toHaveBeenCalledWith('api/splitwise/current-user');
            expect(result.current.data).toEqual({ id: 99 });
        });
    });

    describe('useCreateEvent', () => {
        it('creates an event and invalidates queries', async () => {
            mockPost.mockResolvedValue({ data: { data: { id: 'new-event', name: 'New Event', category: 'Dining', amount: 25, date: 1640995200, line_items: ['line-1', 'line-2'], tags: [], is_duplicate_transaction: false } } });

            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );

            const { result } = renderHook(() => useCreateEvent(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync({
                    name: 'New Event',
                    category: 'Dining',
                    line_items: ['line-1', 'line-2'],
                });
            });

            expect(mockPost).toHaveBeenCalledWith('api/events', {
                name: 'New Event',
                category: 'Dining',
                line_items: ['line-1', 'line-2'],
            });

            expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ['lineItems'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['events'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['tags'], refetchType: 'none' });
        });

        it('handles mutation errors', async () => {
            mockPost.mockRejectedValue(new Error('Create failed'));

            const { result } = renderHook(() => useCreateEvent(), { wrapper: createWrapper() });

            await expect(
                result.current.mutateAsync({
                    name: 'New Event',
                    category: 'Dining',
                    line_items: [],
                })
            ).rejects.toThrow('Create failed');
        });

        it('a failed create leaves the line items listed where they were', async () => {
            mockPost.mockRejectedValue(new Error('Create failed'));
            const queryClient = createTestQueryClient();
            const lineItemsQueryKey = queryKeys.unfiledLineItems();
            queryClient.setQueryDefaults(['lineItems'], { gcTime: 60_000 });
            queryClient.setQueryData(lineItemsQueryKey, [{ id: 'line-1' }, { id: 'line-2' }, { id: 'line-3' }]);
            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );
            const { result } = renderHook(() => useCreateEvent(), { wrapper });

            await act(async () => {
                await expect(result.current.mutateAsync({ name: 'Dinner', category: 'Dining', line_items: ['line-1'] })).rejects.toThrow('Create failed');
            });

            expect(queryClient.getQueryData<Array<{ id: string }>>(lineItemsQueryKey)?.map(lineItem => lineItem.id)).toEqual(['line-1', 'line-2', 'line-3']);
        });
    });

    describe('useCreateManualTransaction', () => {
        it('creates a manual transaction', async () => {
            mockPost.mockResolvedValue({ data: { transaction_id: 'manual_123' } });

            const { result } = renderHook(() => useCreateManualTransaction(), {
                wrapper: createWrapper(),
            });

            await act(async () => {
                await result.current.mutateAsync({
                    date: '2024-01-15',
                    person: 'John Doe',
                    description: 'Cash Payment',
                    amount: 50,
                    payment_method_id: 'pm_cash',
                });
            });

            expect(mockPost).toHaveBeenCalledWith('api/manual_transaction', {
                date: '2024-01-15',
                person: 'John Doe',
                description: 'Cash Payment',
                amount: 50,
                payment_method_id: 'pm_cash',
            });
        });
    });

    describe('useUpdateLineItem', () => {
        it('updates a line item and invalidates related queries', async () => {
            const updatedLineItem = { id: 'line-123', description: 'Coffee', amount: 4.5 };
            mockPut.mockResolvedValue({ data: { data: updatedLineItem } });

            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );

            const { result } = renderHook(() => useUpdateLineItem(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync({
                    lineItemId: 'line-123',
                    date: '2024-01-15',
                    responsible_party: 'Cafe',
                    description: 'Coffee',
                    amount: 4.5,
                    payment_method_id: 'pm_cash',
                    notes: 'Morning',
                });
            });

            expect(mockPut).toHaveBeenCalledWith('api/line_items/line-123', {
                date: '2024-01-15',
                responsible_party: 'Cafe',
                description: 'Coffee',
                amount: 4.5,
                payment_method_id: 'pm_cash',
                notes: 'Morning',
            });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItem', 'line-123'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItems'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['eventLineItems'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['events'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
        });

        it('surfaces update errors for synced line items', async () => {
            mockPut.mockRejectedValue(new Error('Synced line items cannot be edited'));

            const { result } = renderHook(() => useUpdateLineItem(), { wrapper: createWrapper() });

            await expect(
                result.current.mutateAsync({
                    lineItemId: 'line-123',
                    date: '2024-01-15',
                    responsible_party: 'Cafe',
                    description: 'Coffee',
                    amount: 4.5,
                    payment_method_id: 'pm_cash',
                })
            ).rejects.toThrow('Synced line items cannot be edited');
        });
    });

    describe('useCreateSplitwiseExpense', () => {
        it('creating a Splitwise expense returns its imported line item and refetches line items', async () => {
            mockPost.mockResolvedValue({ data: { data: { id: 42, description: 'Dinner', line_item_id: 'li_42' } } });
            const queryClient = createTestQueryClient();
            const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

            const { result } = renderHook(() => useCreateSplitwiseExpense(), {
                wrapper: createWrapper(queryClient),
            });

            let expense;
            await act(async () => {
                expense = await result.current.mutateAsync({
                    description: 'Dinner',
                    amount: 42,
                    friend_ids: [123],
                    split_method: 'equal',
                    owed_shares: null,
                    date: '2024-01-15',
                    currency_code: 'USD',
                });
            });

            expect(expense).toEqual({ id: 42, description: 'Dinner', line_item_id: 'li_42' });
            expect(mockPost).toHaveBeenCalledTimes(1);
            expect(invalidate).toHaveBeenCalledWith({ queryKey: ['lineItems'] });
        });
    });

    describe('useDeleteEvent', () => {
        it('deletes an event and invalidates queries', async () => {
            mockDelete.mockResolvedValue({});

            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );

            const { result } = renderHook(() => useDeleteEvent(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync('event-to-delete');
            });

            expect(mockDelete).toHaveBeenCalledWith('api/events/event-to-delete');
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['events'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItems'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['tags'], refetchType: 'none' });
        });
    });

    describe('event suggestion mutations', () => {
        it('accepts a suggestion with the edited name and category and invalidates event data', async () => {
            mockPost.mockResolvedValue({ data: { data: { id: 'evt-1', name: 'Edited title', category: 'Dining', amount: 25, date: 1640995200, line_items: ['line-1'], tags: [], is_duplicate_transaction: false } } });
            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );
            const { result } = renderHook(() => useAcceptEventSuggestion(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync({ suggestionId: 'es-1', name: 'Edited title', categoryId: 'cat_dining' });
            });

            expect(mockPost).toHaveBeenCalledWith('api/event-suggestions/es-1/accept', { name: 'Edited title', category_id: 'cat_dining' });
            expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ['events'] });
            expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ['lineItems'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
        });

        it('rejects a suggestion and invalidates line items', async () => {
            mockPost.mockResolvedValue({});
            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );
            const { result } = renderHook(() => useRejectEventSuggestion(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync('es-1');
            });

            expect(mockPost).toHaveBeenCalledWith('api/event-suggestions/es-1/reject');
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItems'] });
        });
    });

    describe('useDeleteManualTransaction', () => {
        it('deletes a manual transaction and invalidates line item detail/list queries', async () => {
            mockDelete.mockResolvedValue({});

            const queryClient = createTestQueryClient();
            const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

            const wrapper = ({ children }: { children: React.ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            );

            const { result } = renderHook(() => useDeleteManualTransaction(), { wrapper });

            await act(async () => {
                await result.current.mutateAsync('txn-to-delete');
            });

            expect(mockDelete).toHaveBeenCalledWith('api/manual_transaction/txn-to-delete');
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItem'] });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lineItems'], refetchType: 'none' });
            expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['eventLineItems'] });
        });
    });

    describe('useLogin', () => {
        it('logs in with credentials', async () => {
            mockPost.mockResolvedValue({ data: { token: 'jwt-token' } });

            const { result } = renderHook(() => useLogin(), { wrapper: createWrapper() });

            await act(async () => {
                await result.current.mutateAsync({
                    email: 'test@example.com',
                    password: 'password123',
                });
            });

            expect(mockPost).toHaveBeenCalledWith('api/auth/login', {
                email: 'test@example.com',
                password: 'password123',
            });
        });

        it('handles login failure', async () => {
            mockPost.mockRejectedValue(new Error('Invalid credentials'));

            const { result } = renderHook(() => useLogin(), { wrapper: createWrapper() });

            await expect(
                result.current.mutateAsync({
                    email: 'test@example.com',
                    password: 'wrong-password',
                })
            ).rejects.toThrow('Invalid credentials');
        });
    });

    describe('useLogout', () => {
        it('logs out the user', async () => {
            mockPost.mockResolvedValue({});

            const { result } = renderHook(() => useLogout(), { wrapper: createWrapper() });

            await act(async () => {
                await result.current.mutateAsync();
            });

            expect(mockPost).toHaveBeenCalledWith('api/auth/logout');
        });
    });
});


describe('event prefill requests', () => {
    it('dismissing a suggestion clears the closed modal prefill before it reopens', async () => {
        const suggestion = {
            name: 'Store', category: 'Groceries', source: 'stripe_personal_finance',
            matched_hint_id: 'eh_name_only', matched_hint_name: 'Store title',
        };
        let dismissed = false;
        let finishReevaluation!: () => void;
        mockPost.mockImplementation((url: string) => {
            if (url === 'api/event-suggestions/es_existing/reject') {
                dismissed = true;
                return Promise.resolve({});
            }
            if (dismissed) {
                return new Promise(resolve => {
                    finishReevaluation = () => resolve({ data: { data: { suggestion: null } } });
                });
            }
            return Promise.resolve({ data: { data: { suggestion } } });
        });
        const { result, rerender } = renderHook(({ open }) => ({
            prefill: useEvaluateEventHints(['li_one'], open),
            reject: useRejectEventSuggestion(),
        }), { wrapper: createWrapper(), initialProps: { open: true } });
        await waitFor(() => expect(result.current.prefill.data).toEqual(suggestion));
        rerender({ open: false });

        await act(async () => { await result.current.reject.mutateAsync('es_existing'); });
        await waitFor(() => expect(result.current.prefill.data).toBeUndefined());

        rerender({ open: true });
        expect(result.current.prefill.isLoading).toBe(true);
        expect(result.current.prefill.data).toBeUndefined();
        await act(async () => { finishReevaluation(); });
        await waitFor(() => expect(result.current.prefill.isSuccess).toBe(true));
        expect(result.current.prefill.data).toBeNull();
    });

    it('Stripe evidence passes through without converting the category name to an ID', async () => {
        const suggestion = {
            name: 'Store', category: 'Groceries', category_id: 'cat_groceries',
            source: 'stripe_personal_finance', matched_hint_id: null, matched_hint_name: null,
            source_metadata: { primary_label: 'food_and_drink', detailed_label: 'groceries', confidence_level: 'high', mapping_version: 1 },
        };
        mockPost.mockResolvedValue({ data: { data: { suggestion } } });
        const { result } = renderHook(() => useEvaluateEventHints(['li_one']), { wrapper: createWrapper() });
        await waitFor(() => expect(result.current.data).toEqual(suggestion));
        expect(mockPost).toHaveBeenCalledWith('api/event-hints/evaluate', { line_item_ids: ['li_one'] });
    });

    it('group evidence is requested for the whole selection and passed through unchanged', async () => {
        const suggestion = {
            name: 'Coffee Shop', category: 'Dining', category_id: 'cat_dining',
            source: 'stripe_personal_finance', matched_hint_id: null, matched_hint_name: null,
            source_metadata: {
                mapping_version: 1, selected_count: 2, confidence_level: 'high',
                labels: [
                    { primary_label: 'food_and_drink', detailed_label: 'coffee' },
                    { primary_label: 'food_and_drink', detailed_label: 'restaurants' },
                ],
            },
        };
        mockPost.mockResolvedValue({ data: { data: { suggestion } } });
        const { result } = renderHook(() => useEvaluateEventHints(['li_coffee', 'li_dinner']), { wrapper: createWrapper() });
        await waitFor(() => expect(result.current.data).toEqual(suggestion));
        expect(mockPost).toHaveBeenCalledWith('api/event-hints/evaluate', { line_item_ids: ['li_coffee', 'li_dinner'] });
    });

    it('a late response for an old selection cannot prefill the current selection', async () => {
        let finishOld!: (value: unknown) => void;
        mockPost.mockImplementation((_url, body) => body.line_item_ids[0] === 'li_old'
            ? new Promise(resolve => { finishOld = resolve; })
            : Promise.resolve({ data: { data: { suggestion: null } } }));
        const { result, rerender } = renderHook(({ ids }) => useEvaluateEventHints(ids), {
            wrapper: createWrapper(), initialProps: { ids: ['li_old'] },
        });
        rerender({ ids: ['li_new'] });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        await act(async () => finishOld({ data: { data: { suggestion: { name: 'Old', category: 'Rent' } } } }));
        expect(result.current.data).toBeNull();
    });

    it('request failure is exposed without a suggestion', async () => {
        mockPost.mockRejectedValue(new Error('Unavailable'));
        const { result } = renderHook(() => useEvaluateEventHints(['li_failure']), { wrapper: createWrapper() });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.data).toBeUndefined();
    });
});
