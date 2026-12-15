import { keepPreviousData, QueryClient, useInfiniteQuery, useMutation, UseMutationResult, useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { components } from '../types/api.generated';
import axiosInstance from '../utils/axiosInstance';

type Schemas = components['schemas'];

export type EventInterface = Schemas['EventSingleResponse.EventOut'];
export type LineItemInterface = Schemas['LineItemPageResponse.LineItemOut'];

export interface LineItemFilters {
  paymentMethod: string;
  search: string;
  startDate: string; // YYYY-MM-DD, inclusive
  endDate: string;
}

// Query Keys
export const queryKeys = {
  event: (eventId: string) => ['event', eventId] as const,
  events: (startTime?: number, endTime?: number) => ['events', startTime, endTime] as const,
  lineItem: (lineItemId: string) => ['lineItem', lineItemId] as const,
  unfiledLineItems: () => ['lineItems', 'unfiled'] as const,
  lineItemPages: (filters: LineItemFilters) => ['lineItems', 'pages', filters] as const,
  eventLineItems: (eventId: string) => ['eventLineItems', eventId] as const,
  monthlyBreakdown: () => ['monthlyBreakdown'] as const,
  connectedAccounts: () => ['connectedAccounts'] as const,
  accountsAndBalances: () => ['accountsAndBalances'] as const,
  paymentMethods: () => ['paymentMethods'] as const,
  splitwiseFriends: () => ['splitwiseFriends'] as const,
  splitwiseCurrentUser: () => ['splitwiseCurrentUser'] as const,
  tags: () => ['tags'] as const,
  eventHints: () => ['eventHints'] as const,
  eventHintSuggestion: (lineItemIds: string[]) => ['eventHintSuggestion', lineItemIds] as const,
  categories: () => ['categories'] as const,
};

const MINUTE_MS = 60 * 1000;
const LIST_STALE_TIME_MS = 5 * MINUTE_MS;
const LOOKUP_STALE_TIME_MS = 10 * MINUTE_MS;

const listQueryOptions = {
  placeholderData: keepPreviousData,
  staleTime: LIST_STALE_TIME_MS,
};

type QueryRoot = ReturnType<typeof queryKeys[keyof typeof queryKeys]>[0];

// After a change, refetch what it affects on screen now, and mark `later` stale so it refetches when next shown
function invalidate(queryClient: QueryClient, now: QueryRoot[], later: QueryRoot[] = []) {
  now.forEach(root => queryClient.invalidateQueries({ queryKey: [root] }));
  later.forEach(root => queryClient.invalidateQueries({ queryKey: [root], refetchType: 'none' }));
}

// Query Hooks
export function useEvents(startTime?: number, endTime?: number): UseQueryResult<EventInterface[]> {
  return useQuery({
    queryKey: queryKeys.events(startTime, endTime),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['EventListResponse']>('api/events', { params: { start_time: startTime, end_time: endTime } });
      return response.data.data;
    },
    enabled: !!startTime && !!endTime,
    ...listQueryOptions,
  });
}

export function useEvent(eventId: string): UseQueryResult<EventInterface> {
  return useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['EventSingleResponse']>(`api/events/${eventId}`);
      return response.data.data;
    },
    enabled: !!eventId,
    staleTime: LIST_STALE_TIME_MS,
  });
}

// The Inbox: every line item not yet filed into an expense. One query feeds the Inbox, its badge and Spending's note.
export function useUnfiledLineItems(enabled = true): UseQueryResult<LineItemInterface[]> {
  return useQuery({
    queryKey: queryKeys.unfiledLineItems(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['LineItemPageResponse']>('api/line_items', { params: { only_line_items_to_review: true } });
      return response.data.data;
    },
    enabled,
    ...listQueryOptions,
  });
}

/** Takes filed line items out of the Inbox at once, rather than when the refetch lands. */
export function useRemoveUnfiledLineItems(): (lineItemIds: string[]) => void {
  const queryClient = useQueryClient();
  return useCallback((lineItemIds: string[]) => {
    queryClient.setQueryData<LineItemInterface[]>(queryKeys.unfiledLineItems(),
      lineItems => lineItems?.filter(lineItem => !lineItemIds.includes(lineItem.id)));
  }, [queryClient]);
}

export const LINE_ITEM_PAGE_SIZE = 100;

// Every transaction, filed or not, filtered on the server and fetched a page at a time
export function useLineItemPages(filters: LineItemFilters) {
  return useInfiniteQuery({
    queryKey: queryKeys.lineItemPages(filters),
    queryFn: async ({ pageParam }) => {
      const { paymentMethod, search, startDate, endDate } = filters;
      const response = await axiosInstance.get<Schemas['LineItemPageResponse']>('api/line_items', {
        params: {
          limit: LINE_ITEM_PAGE_SIZE,
          ...(pageParam > 0 && { offset: pageParam }),
          ...(paymentMethod !== 'All' && { payment_method: paymentMethod }),
          ...(search && { search }),
          ...(startDate && { start_date: startDate }),
          ...(endDate && { end_date: endDate }),
        },
      });
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => lastPage.length < LINE_ITEM_PAGE_SIZE ? undefined : allPages.length * LINE_ITEM_PAGE_SIZE,
    ...listQueryOptions,
  });
}

export function useLineItem(lineItemId: string): UseQueryResult<LineItemInterface> {
  return useQuery({
    queryKey: queryKeys.lineItem(lineItemId),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['LineItemSingleResponse']>(`api/line_items/${lineItemId}`);
      return response.data.data;
    },
    enabled: !!lineItemId,
    staleTime: LIST_STALE_TIME_MS,
  });
}

export function useEventLineItems(eventId: string): UseQueryResult<LineItemInterface[]> {
  return useQuery({
    queryKey: queryKeys.eventLineItems(eventId),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['LineItemListResponse']>(`api/events/${eventId}/line_items_for_event`);
      return response.data.data;
    },
    enabled: !!eventId,
    ...listQueryOptions,
  });
}

export type MonthlyBreakdownData = Schemas['MonthlyBreakdownResponse']['data'];

export function useMonthlyBreakdown(): UseQueryResult<MonthlyBreakdownData> {
  return useQuery({
    queryKey: queryKeys.monthlyBreakdown(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['MonthlyBreakdownResponse']>('api/monthly_breakdown');
      return response.data.data;
    },
    staleTime: LIST_STALE_TIME_MS,
  });
}

export type StripeAccount = Schemas['ConnectedAccountListResponse.BankAccountOut'];
export type ConnectedAccount = Schemas['ConnectedAccountListResponse.ConnectedAccountOut'];
export type AccountsAndBalances = Schemas['AccountBalancesResponse']['data'];

export function useConnectedAccounts(): UseQueryResult<ConnectedAccount[]> {
  return useQuery({
    queryKey: queryKeys.connectedAccounts(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['ConnectedAccountListResponse']>('api/connected_accounts');
      return response.data.data;
    },
  });
}

export function useAccountsAndBalances(): UseQueryResult<AccountsAndBalances> {
  return useQuery({
    queryKey: queryKeys.accountsAndBalances(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['AccountBalancesResponse']>('api/accounts_and_balances');
      return response.data.data;
    },
  });
}

export type PaymentMethod = Schemas['PaymentMethodListResponse.PaymentMethodOut'];

export function usePaymentMethods(): UseQueryResult<PaymentMethod[]> {
  return useQuery({
    queryKey: queryKeys.paymentMethods(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['PaymentMethodListResponse']>('api/payment_methods');
      return response.data.data;
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

export type SplitwiseFriend = Schemas['SplitwiseFriendListResponse.SplitwiseFriendOut'];
export type SplitwiseCurrentUser = Schemas['SplitwiseCurrentUserResponse.SplitwiseCurrentUserOut'];

export function useSplitwiseFriends(enabled: boolean = true): UseQueryResult<SplitwiseFriend[]> {
  return useQuery({
    queryKey: queryKeys.splitwiseFriends(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['SplitwiseFriendListResponse']>('api/splitwise/friends');
      return response.data.data;
    },
    enabled,
  });
}

export function useSplitwiseCurrentUser(enabled: boolean = true): UseQueryResult<SplitwiseCurrentUser> {
  return useQuery({
    queryKey: queryKeys.splitwiseCurrentUser(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['SplitwiseCurrentUserResponse']>('api/splitwise/current-user');
      return response.data.data;
    },
    enabled,
  });
}

export type Tag = Schemas['TagListResponse.TagOut'];

export function useTags(): UseQueryResult<Tag[]> {
  return useQuery({
    queryKey: queryKeys.tags(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['TagListResponse']>('api/tags');
      return response.data.data;
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

// Mutation Hooks
type CreateEventData = Schemas['EventCreateIn'];

export function useCreateEvent(): UseMutationResult<EventInterface, Error, CreateEventData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (eventData: CreateEventData) => {
      const response = await axiosInstance.post<Schemas['EventSingleResponse']>('api/events', eventData);
      return response.data.data;
    },
    // The line items stay listed until the event is created: the Inbox removes them itself on success, and removing
    // them early would switch the form away from them and lose what was entered if creation fails. A refetch started
    // earlier (say, by creating a Splitwise expense) is cancelled so it can't bring them back once filed.
    onMutate: () => queryClient.cancelQueries({ queryKey: ['lineItems'] }),
    onSuccess: () => invalidate(queryClient, [], ['events', 'monthlyBreakdown', 'tags']),
    onSettled: () => invalidate(queryClient, ['lineItems']),
  });
}

type UpdateEventData = Schemas['EventUpdateIn'] & { eventId: string };

export function useUpdateEvent(): UseMutationResult<EventInterface, Error, UpdateEventData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, ...eventData }: UpdateEventData) => {
      const response = await axiosInstance.put<Schemas['EventSingleResponse']>(`api/events/${eventId}`, eventData);
      return response.data.data;
    },
    onSuccess: () => invalidate(queryClient, ['event', 'events', 'eventLineItems'], ['lineItems', 'monthlyBreakdown', 'tags']),
  });
}

export type CreateManualTransactionData = Schemas['ManualTransactionCreateIn'];

export function useCreateManualTransaction(): UseMutationResult<Schemas['ManualTransactionCreateResponse.ManualTransactionOut'], Error, CreateManualTransactionData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (transactionData: CreateManualTransactionData) => {
      const response = await axiosInstance.post<Schemas['ManualTransactionCreateResponse']>('api/manual_transaction', transactionData);
      return response.data.data;
    },
    onSuccess: () => invalidate(queryClient, ['lineItems'], ['events', 'monthlyBreakdown']),
  });
}

export type UpdateLineItemData = Schemas['LineItemUpdateIn'] & { lineItemId: string };

export function useUpdateLineItem(): UseMutationResult<LineItemInterface, Error, UpdateLineItemData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ lineItemId, ...lineItemData }: UpdateLineItemData) => {
      const response = await axiosInstance.put<Schemas['LineItemSingleResponse']>(`api/line_items/${lineItemId}`, lineItemData);
      return response.data.data;
    },
    onSuccess: (lineItem) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.lineItem(lineItem.id) });
      invalidate(queryClient, ['lineItems', 'eventLineItems'], ['events', 'monthlyBreakdown']);
    },
  });
}

export type CreateSplitwiseExpenseData = Schemas['SplitwiseExpenseCreateIn'];

export type SplitwiseExpense = Schemas['SplitwiseExpenseCreateResponse.SplitwiseExpenseOut'];

export function useCreateSplitwiseExpense(): UseMutationResult<SplitwiseExpense, Error, CreateSplitwiseExpenseData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseData: CreateSplitwiseExpenseData) => {
      const response = await axiosInstance.post<Schemas['SplitwiseExpenseCreateResponse']>('api/splitwise/expenses', expenseData);
      return response.data.data;
    },
    // The server imports the new expense before responding, so its line item is already there to fetch
    onSuccess: () => invalidate(queryClient, ['connectedAccounts', 'lineItems']),
  });
}

export function useDeleteManualTransaction(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (transactionId: string) => {
      await axiosInstance.delete(`api/manual_transaction/${transactionId}`);
    },
    onSuccess: () => invalidate(queryClient, ['lineItem', 'events', 'eventLineItems'], ['lineItems', 'monthlyBreakdown']),
  });
}

export function useDeleteEvent(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (eventId: string) => {
      await axiosInstance.delete(`api/events/${eventId}`);
    },
    onSuccess: () => invalidate(queryClient, ['event', 'events'], ['lineItems', 'monthlyBreakdown', 'tags']),
  });
}

type LoginCredentials = Schemas['LoginIn'];

export function useLogin(): UseMutationResult<void, Error, LoginCredentials> {
  return useMutation({
    mutationFn: async (credentials: LoginCredentials) => {
      await axiosInstance.post('api/auth/login', credentials);
    },
  });
}

export function useLogout(): UseMutationResult<void, Error, void> {
  return useMutation({
    mutationFn: async () => {
      await axiosInstance.post('api/auth/logout');
    },
  });
}

export function useRefreshAllData(): UseMutationResult<LineItemInterface[], Error, void> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const response = await axiosInstance.post<Schemas['LineItemListResponse']>('api/refresh/all');
      return response.data.data;
    },
    // The response is the Inbox after syncing, so it needs no refetch
    onSuccess: (unfiled) => {
      queryClient.setQueryData(queryKeys.unfiledLineItems(), unfiled);
      queryClient.invalidateQueries({ queryKey: ['lineItems', 'pages'] });
      invalidate(queryClient, ['events', 'monthlyBreakdown']);
    },
  });
}

type RefreshAccountData = Schemas['RefreshAccountIn'];

export function useRefreshAccount(): UseMutationResult<void, Error, RefreshAccountData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: RefreshAccountData) => {
      await axiosInstance.post('api/refresh/account', data);
    },
    onSuccess: () => invalidate(queryClient, ['connectedAccounts', 'accountsAndBalances', 'lineItems'], ['events', 'monthlyBreakdown']),
  });
}

export function useSubscribeToAccount(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (accountId: string) => {
      await axiosInstance.post('api/subscribe_to_account', { account_id: accountId } satisfies Schemas['SubscribeIn']);
    },
    onSuccess: () => invalidate(queryClient, ['connectedAccounts', 'accountsAndBalances']),
  });
}

export function useRelinkAccount(): UseMutationResult<string, Error, string> {
  return useMutation({
    mutationFn: async (accountId: string) => {
      const response = await axiosInstance.post<Schemas['RelinkResponse']>(`api/relink_account/${accountId}`);
      // Empty when the account doesn't need relinking, which leaves Stripe's window closed
      return response.data.data.client_secret ?? '';
    },
  });
}

export function useCreateFinancialConnectionsSession(): UseMutationResult<string, Error, void> {
  return useMutation({
    mutationFn: async () => {
      const response = await axiosInstance.post<Schemas['SessionResponse']>('api/create-fc-session');
      return response.data.data.client_secret;
    },
  });
}

// Event Hints
export type EventHint = Schemas['EventHintListResponse.EventHintOut'];
export type EventHintSuggestion = Schemas['EventHintSuggestionResponse.EventHintSuggestionOut'];

interface AcceptEventSuggestionData {
  suggestionId: string;
  name: string;
  categoryId?: string;
}

export function useAcceptEventSuggestion(): UseMutationResult<EventInterface, Error, AcceptEventSuggestionData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ suggestionId, name, categoryId }: AcceptEventSuggestionData) => {
      const body: Schemas['EventSuggestionAcceptIn'] = { name, category_id: categoryId };
      const response = await axiosInstance.post<Schemas['EventSingleResponse']>(`api/event-suggestions/${suggestionId}/accept`, body);
      return response.data.data;
    },
    onSuccess: () => invalidate(queryClient, ['events', 'lineItems', 'monthlyBreakdown']),
  });
}

export function useRejectEventSuggestion(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (suggestionId: string) => {
      await axiosInstance.post(`api/event-suggestions/${suggestionId}/reject`);
    },
    onSuccess: () => {
      invalidate(queryClient, ['lineItems']);
      // A reopened modal must wait for fresh evidence instead of using a dismissed prefill.
      queryClient.resetQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

export type CategoryOption = Schemas['CategoryListResponse.CategoryOut'];

export function useEventHints(): UseQueryResult<EventHint[]> {
  return useQuery({
    queryKey: queryKeys.eventHints(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['EventHintListResponse']>('api/event-hints');
      return response.data.data;
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

export function useCategories(): UseQueryResult<CategoryOption[]> {
  return useQuery({
    queryKey: queryKeys.categories(),
    queryFn: async () => {
      const response = await axiosInstance.get<Schemas['CategoryListResponse']>('api/categories');
      return response.data.data;
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

type CreateCategoryData = Schemas['CategoryCreateIn'];

export function useCreateCategory(): UseMutationResult<CategoryOption, Error, CreateCategoryData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateCategoryData) => {
      const response = await axiosInstance.post<Schemas['CategorySingleResponse']>('api/categories', data);
      return response.data.data;
    },
    onSuccess: () => invalidate(queryClient, ['categories']),
  });
}

type UpdateCategoryData = Schemas['CategoryUpdateIn'] & { id: string };

export function useUpdateCategory(): UseMutationResult<CategoryOption, Error, UpdateCategoryData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateCategoryData) => {
      const response = await axiosInstance.put<Schemas['CategorySingleResponse']>(`api/categories/${id}`, data);
      return response.data.data;
    },
    onSuccess: () => invalidate(queryClient, ['categories']),
  });
}

export function useDeleteCategory(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await axiosInstance.delete(`api/categories/${id}`);
    },
    onSuccess: () => invalidate(queryClient, ['categories']),
  });
}

export function useEvaluateEventHints(lineItemIds: string[], enabled: boolean = true): UseQueryResult<EventHintSuggestion | null> {
  return useQuery({
    queryKey: queryKeys.eventHintSuggestion(lineItemIds),
    queryFn: async () => {
      if (lineItemIds.length === 0) return null;
      const response = await axiosInstance.post<Schemas['EventHintSuggestionResponse']>('api/event-hints/evaluate', { line_item_ids: lineItemIds });
      return response.data.data.suggestion;
    },
    enabled: enabled && lineItemIds.length > 0,
    staleTime: LIST_STALE_TIME_MS,
  });
}

type CreateEventHintData = Schemas['EventHintCreateIn'];

export function useCreateEventHint(): UseMutationResult<EventHint, Error, CreateEventHintData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateEventHintData) => {
      const response = await axiosInstance.post<Schemas['EventHintSingleResponse']>('api/event-hints', data);
      return response.data.data;
    },
    // Hints decide suggestions, so cached suggestions go stale with them
    onSuccess: () => invalidate(queryClient, ['eventHints', 'eventHintSuggestion']),
  });
}

type UpdateEventHintData = Schemas['EventHintUpdateIn'] & { id: string };

export function useUpdateEventHint(): UseMutationResult<EventHint, Error, UpdateEventHintData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateEventHintData) => {
      const response = await axiosInstance.put<Schemas['EventHintSingleResponse']>(`api/event-hints/${id}`, data);
      return response.data.data;
    },
    // Hints decide suggestions, so cached suggestions go stale with them
    onSuccess: () => invalidate(queryClient, ['eventHints', 'eventHintSuggestion']),
  });
}

export function useDeleteEventHint(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await axiosInstance.delete(`api/event-hints/${id}`);
    },
    // Hints decide suggestions, so cached suggestions go stale with them
    onSuccess: () => invalidate(queryClient, ['eventHints', 'eventHintSuggestion']),
  });
}

export function useReorderEventHints(): UseMutationResult<void, Error, string[]> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (hintIds: string[]) => {
      await axiosInstance.put('api/event-hints/reorder', { hint_ids: hintIds });
    },
    // Order decides which hint matches first, so cached suggestions go stale with it
    onSuccess: () => invalidate(queryClient, ['eventHints', 'eventHintSuggestion']),
  });
}

export function useValidateCelExpression(): UseMutationResult<Schemas['CelValidationResponse.CelValidationResult'], Error, string> {
  return useMutation({
    mutationFn: async (celExpression: string) => {
      const response = await axiosInstance.post<Schemas['CelValidationResponse']>('api/event-hints/validate', { cel_expression: celExpression });
      return response.data.data;
    },
  });
}
