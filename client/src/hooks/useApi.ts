import { keepPreviousData, useMutation, UseMutationResult, useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { EventInterface } from '../components/Event';
import { LineItemInterface } from '../contexts/LineItemsContext';
import type { components } from '../types/api.generated';
import axiosInstance from '../utils/axiosInstance';

// Query Keys
export const queryKeys = {
  event: (eventId: string) => ['event', eventId] as const,
  events: (startTime?: number, endTime?: number, limit?: number, offset?: number) =>
    limit !== undefined || offset !== undefined
      ? ['events', startTime, endTime, limit, offset] as const
      : ['events', startTime, endTime] as const,
  lineItem: (lineItemId: string) => ['lineItem', lineItemId] as const,
  lineItems: (params?: { onlyLineItemsToReview?: boolean; paymentMethod?: string; limit?: number; offset?: number }) =>
    ['lineItems', params] as const,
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

// Query Hooks
export function useEvents(startTime?: number, endTime?: number, limit?: number, offset?: number): UseQueryResult<EventInterface[]> {
  return useQuery({
    queryKey: queryKeys.events(startTime, endTime, limit, offset),
    queryFn: async () => {
      const response = await axiosInstance.get('api/events', {
        params: {
          start_time: startTime,
          end_time: endTime,
          ...(limit !== undefined && { limit }),
          ...(offset !== undefined && offset > 0 && { offset }),
        },
      });
      return response.data.data as EventInterface[];
    },
    enabled: !!startTime && !!endTime,
    ...listQueryOptions,
  });
}

export function useEvent(eventId: string): UseQueryResult<EventInterface> {
  return useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: async () => {
      const response = await axiosInstance.get(`api/events/${eventId}`);
      return response.data as EventInterface;
    },
    enabled: !!eventId,
    staleTime: LIST_STALE_TIME_MS,
  });
}

export function useLineItems(params?: { onlyLineItemsToReview?: boolean; paymentMethod?: string; enabled?: boolean; limit?: number; offset?: number }): UseQueryResult<LineItemInterface[]> {
  return useQuery({
    queryKey: queryKeys.lineItems(params ? {
      onlyLineItemsToReview: params.onlyLineItemsToReview,
      paymentMethod: params.paymentMethod,
      limit: params.limit,
      offset: params.offset,
    } : undefined),
    queryFn: async () => {
      const queryParams: Record<string, string | boolean | number> = {};

      if (params?.onlyLineItemsToReview) {
        queryParams.only_line_items_to_review = true;
      }
      if (params?.paymentMethod && params.paymentMethod !== 'All') {
        queryParams.payment_method = params.paymentMethod;
      }
      if (params?.limit !== undefined) {
        queryParams.limit = params.limit;
      }
      if (params?.offset !== undefined && params.offset > 0) {
        queryParams.offset = params.offset;
      }

      const response = await axiosInstance.get('api/line_items', { params: queryParams });
      return response.data.data as LineItemInterface[];
    },
    enabled: params?.enabled ?? true,
    ...listQueryOptions,
  });
}

export function useLineItem(lineItemId: string): UseQueryResult<LineItemInterface> {
  return useQuery({
    queryKey: queryKeys.lineItem(lineItemId),
    queryFn: async () => {
      const response = await axiosInstance.get(`api/line_items/${lineItemId}`);
      return response.data as LineItemInterface;
    },
    enabled: !!lineItemId,
    staleTime: LIST_STALE_TIME_MS,
  });
}

export function useEventLineItems(eventId: string): UseQueryResult<LineItemInterface[]> {
  return useQuery({
    queryKey: queryKeys.eventLineItems(eventId),
    queryFn: async () => {
      const response = await axiosInstance.get(`api/events/${eventId}/line_items_for_event`);
      return response.data.data as LineItemInterface[];
    },
    enabled: !!eventId,
    ...listQueryOptions,
  });
}

export interface MonthlyBreakdownData {
  [category: string]: Array<{ amount: number; date: string }>;
}

export function useMonthlyBreakdown(): UseQueryResult<MonthlyBreakdownData> {
  return useQuery({
    queryKey: queryKeys.monthlyBreakdown(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/monthly_breakdown');
      return response.data;
    },
    staleTime: LIST_STALE_TIME_MS,
  });
}

export interface StripeAccount {
  id: string;
  institution_name: string;
  display_name: string;
  last4: string;
  status: 'active' | 'inactive';
  subcategory: string;
}

export interface ConnectedAccount {
  venmo?: string[];
  splitwise?: string[];
  stripe?: StripeAccount[];
}

export interface AccountBalance {
  balance: number | null;
  as_of: number | null;
  status: 'active' | 'inactive';
  can_relink?: boolean;
}

export type AccountsAndBalances = Record<string, AccountBalance>;

export function useConnectedAccounts(): UseQueryResult<ConnectedAccount[]> {
  return useQuery({
    queryKey: queryKeys.connectedAccounts(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/connected_accounts');
      return response.data as ConnectedAccount[];
    },
  });
}

export function useAccountsAndBalances(): UseQueryResult<AccountsAndBalances> {
  return useQuery({
    queryKey: queryKeys.accountsAndBalances(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/accounts_and_balances');
      return response.data;
    },
  });
}

export interface PaymentMethod {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
}

export function usePaymentMethods(): UseQueryResult<PaymentMethod[]> {
  return useQuery({
    queryKey: queryKeys.paymentMethods(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/payment_methods');
      return response.data.data as PaymentMethod[];
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

export type SplitwiseFriend = components['schemas']['SplitwiseFriendListResponse.SplitwiseFriendOut'];
export type SplitwiseCurrentUser = components['schemas']['SplitwiseCurrentUserResponse.SplitwiseCurrentUserOut'];

export function useSplitwiseFriends(enabled: boolean = true): UseQueryResult<SplitwiseFriend[]> {
  return useQuery({
    queryKey: queryKeys.splitwiseFriends(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/splitwise/friends');
      return response.data.data as SplitwiseFriend[];
    },
    enabled,
  });
}

export function useSplitwiseCurrentUser(enabled: boolean = true): UseQueryResult<SplitwiseCurrentUser> {
  return useQuery({
    queryKey: queryKeys.splitwiseCurrentUser(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/splitwise/current-user');
      return response.data.data as SplitwiseCurrentUser;
    },
    enabled,
  });
}

export interface Tag {
  id: string;
  name: string;
}

export function useTags(): UseQueryResult<Tag[]> {
  return useQuery({
    queryKey: queryKeys.tags(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/tags');
      return response.data.data as Tag[];
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

// Mutation Hooks
interface CreateEventData {
  name: string;
  category: string;
  line_items: string[];
  date?: string;
  is_duplicate_transaction?: boolean;
  tags?: string[];
}

export function useCreateEvent(): UseMutationResult<unknown, Error, CreateEventData> {
  const queryClient = useQueryClient();

  interface CreateEventMutationContext {
    optimisticRemovals: Array<[
      readonly unknown[],
      LineItemInterface[] | undefined,
      LineItemInterface[],
    ]>;
  }

  return useMutation({
    mutationFn: async (eventData: CreateEventData) => {
      const response = await axiosInstance.post('api/events', eventData);
      return response.data;
    },
    onMutate: async (eventData) => {
      await queryClient.cancelQueries({ queryKey: ['lineItems'] });
      const previousLineItems = queryClient.getQueriesData<LineItemInterface[]>({ queryKey: ['lineItems'] });
      const reviewedIds = new Set(eventData.line_items);
      const optimisticRemovals = previousLineItems.map(([queryKey, data]) => [
        queryKey,
        data,
        data?.filter((lineItem) => reviewedIds.has(lineItem.id)) ?? [],
      ] as [readonly unknown[], LineItemInterface[] | undefined, LineItemInterface[]]);

      queryClient.setQueriesData<LineItemInterface[]>({ queryKey: ['lineItems'] }, (old) =>
        old?.filter((lineItem) => !reviewedIds.has(lineItem.id))
      );

      return { optimisticRemovals } satisfies CreateEventMutationContext;
    },
    onError: (_error, _eventData, context: CreateEventMutationContext | undefined) => {
      context?.optimisticRemovals.forEach(([queryKey, previousData, removedLineItems]) => {
        queryClient.setQueryData<LineItemInterface[]>(queryKey, (currentData) => {
          if (currentData === undefined) return previousData;

          const currentIds = new Set(currentData.map((lineItem) => lineItem.id));
          return [...currentData, ...removedLineItems.filter((lineItem) => !currentIds.has(lineItem.id))];
        });
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['tags'], refetchType: 'none' });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
    },
  });
}

interface UpdateEventData {
  eventId: string;
  name: string;
  category: string;
  line_items: string[];
  date?: string;
  is_duplicate_transaction?: boolean;
  tags?: string[];
}

export function useUpdateEvent(): UseMutationResult<unknown, Error, UpdateEventData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, ...eventData }: UpdateEventData) => {
      const response = await axiosInstance.put(`api/events/${eventId}`, eventData);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['eventLineItems'] });
      queryClient.invalidateQueries({ queryKey: ['lineItems'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['tags'], refetchType: 'none' });
    },
  });
}

export interface CreateManualTransactionData {
  date: string;              // YYYY-MM-DD format
  person: string;
  description: string;
  amount: number;
  payment_method_id: string; // ID of the payment method (e.g., pm_xxx)
}

export function useCreateManualTransaction(): UseMutationResult<unknown, Error, CreateManualTransactionData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (transactionData: CreateManualTransactionData) => {
      const response = await axiosInstance.post('api/manual_transaction', transactionData);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      queryClient.invalidateQueries({ queryKey: ['events'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
    },
  });
}

export interface UpdateLineItemData {
  lineItemId: string;
  date: string;
  responsible_party: string;
  description: string;
  amount: number;
  payment_method_id: string;
  notes?: string;
}

export function useUpdateLineItem(): UseMutationResult<LineItemInterface, Error, UpdateLineItemData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ lineItemId, ...lineItemData }: UpdateLineItemData) => {
      const response = await axiosInstance.put(`api/line_items/${lineItemId}`, lineItemData);
      return response.data as LineItemInterface;
    },
    onSuccess: (lineItem) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.lineItem(lineItem.id) });
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      queryClient.invalidateQueries({ queryKey: ['eventLineItems'] });
      queryClient.invalidateQueries({ queryKey: ['events'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
    },
  });
}

export type CreateSplitwiseExpenseData = components['schemas']['SplitwiseExpenseCreateIn'];

export function useCreateSplitwiseExpense(): UseMutationResult<unknown, Error, CreateSplitwiseExpenseData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseData: CreateSplitwiseExpenseData) => {
      const response = await axiosInstance.post('api/splitwise/expenses', expenseData);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connectedAccounts'] });
      void axiosInstance
        .post('api/refresh/account', { accountId: 'splitwise', source: 'splitwise' })
        .then(() => queryClient.invalidateQueries({ queryKey: ['lineItems'] }))
        .catch((error) => console.error('Failed to refresh Splitwise after expense creation', error));
    },
  });
}

export function useDeleteManualTransaction(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (transactionId: string) => {
      await axiosInstance.delete(`api/manual_transaction/${transactionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lineItem'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['eventLineItems'] });
      queryClient.invalidateQueries({ queryKey: ['lineItems'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
    },
  });
}

export function useDeleteEvent(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (eventId: string) => {
      await axiosInstance.delete(`api/events/${eventId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['lineItems'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['tags'], refetchType: 'none' });
    },
  });
}

interface LoginCredentials {
  email: string;
  password: string;
}

export function useLogin(): UseMutationResult<unknown, Error, LoginCredentials> {
  return useMutation({
    mutationFn: async (credentials: LoginCredentials) => {
      const response = await axiosInstance.post('api/auth/login', credentials);
      return response.data;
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
      const response = await axiosInstance.post('api/refresh/all');
      return response.data.data as LineItemInterface[];
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'] });
    },
  });
}

interface RefreshAccountData {
  accountId: string;
  source: 'stripe' | 'venmo' | 'splitwise';
}

export function useRefreshAccount(): UseMutationResult<void, Error, RefreshAccountData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ accountId, source }: RefreshAccountData) => {
      await axiosInstance.post('api/refresh/account', { accountId, source });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connectedAccounts'] });
      queryClient.invalidateQueries({ queryKey: ['accountsAndBalances'] });
      queryClient.invalidateQueries({ queryKey: ['events'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      queryClient.invalidateQueries({ queryKey: ['monthlyBreakdown'], refetchType: 'none' });
    },
  });
}

export type LinkAccountsResult = components['schemas']['CreateAccountsResponse.CreateAccountsOut'];

// Subscribes to accounts linked through Stripe so their transactions sync, and saves the ones that succeed
export function useLinkAccounts(): UseMutationResult<LinkAccountsResult, Error, string[]> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (accountIds: string[]) => {
      const response = await axiosInstance.post('api/create_accounts', { account_ids: accountIds });
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connectedAccounts'] });
      queryClient.invalidateQueries({ queryKey: ['accountsAndBalances'] });
    },
  });
}

export function useRelinkAccount(): UseMutationResult<string, Error, string> {
  return useMutation({
    mutationFn: async (accountId: string) => {
      const response = await axiosInstance.post(`api/relink_account/${accountId}`);
      return response.data.clientSecret;
    },
  });
}

export function useCreateFinancialConnectionsSession(): UseMutationResult<string, Error, void> {
  return useMutation({
    mutationFn: async () => {
      const response = await axiosInstance.post('api/create-fc-session');
      return response.data.clientSecret;
    },
  });
}

// Event Hints
export interface EventHint {
  id: string;
  name: string;
  cel_expression: string;
  prefill_name: string;
  prefill_category: string | null;
  prefill_category_id: string | null;
  display_order: number;
  is_active: boolean;
}

export interface EventHintSuggestion {
  name: string;
  category: string | null;
  matched_hint_id: string | null;
  matched_hint_name: string | null;
  category_id?: string | null;
  source?: 'event_hint' | 'stripe_personal_finance';
  source_metadata?: {
    mapping_version?: number;
    primary_label?: string;
    detailed_label?: string | null;
    confidence_level?: string;
    // Group suggestions: unique selected items and the distinct labels that agreed.
    selected_count?: number;
    labels?: { primary_label: string; detailed_label: string | null }[];
    name_hint_id?: string;
    name_hint_name?: string;
  };
}

interface AcceptEventSuggestionData {
  suggestionId: string;
  name: string;
  categoryId?: string;
}

export function useAcceptEventSuggestion(): UseMutationResult<EventInterface, Error, AcceptEventSuggestionData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ suggestionId, name, categoryId }: AcceptEventSuggestionData) => {
      const response = await axiosInstance.post(`api/event-suggestions/${suggestionId}/accept`, { name, category_id: categoryId });
      return response.data as EventInterface;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.monthlyBreakdown() });
    },
  });
}

export function useRejectEventSuggestion(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (suggestionId: string) => {
      await axiosInstance.post(`api/event-suggestions/${suggestionId}/reject`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lineItems'] });
      // A reopened modal must wait for fresh evidence instead of using a dismissed prefill.
      queryClient.resetQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

export type CategoryOption = components['schemas']['CategoryListResponse.CategoryOut'];

export function useEventHints(): UseQueryResult<EventHint[]> {
  return useQuery({
    queryKey: queryKeys.eventHints(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/event-hints');
      return response.data.data as EventHint[];
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

export function useCategories(): UseQueryResult<CategoryOption[]> {
  return useQuery({
    queryKey: queryKeys.categories(),
    queryFn: async () => {
      const response = await axiosInstance.get('api/categories');
      return response.data.data as CategoryOption[];
    },
    staleTime: LOOKUP_STALE_TIME_MS,
  });
}

type CreateCategoryData = components['schemas']['CategoryCreateIn'];

export function useCreateCategory(): UseMutationResult<CategoryOption, Error, CreateCategoryData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateCategoryData) => {
      const response = await axiosInstance.post('api/categories', data);
      return response.data.data as CategoryOption;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

type UpdateCategoryData = components['schemas']['CategoryUpdateIn'] & { id: string };

export function useUpdateCategory(): UseMutationResult<CategoryOption, Error, UpdateCategoryData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateCategoryData) => {
      const response = await axiosInstance.put(`api/categories/${id}`, data);
      return response.data.data as CategoryOption;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useDeleteCategory(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await axiosInstance.delete(`api/categories/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useEvaluateEventHints(lineItemIds: string[], enabled: boolean = true): UseQueryResult<EventHintSuggestion | null> {
  return useQuery({
    queryKey: queryKeys.eventHintSuggestion(lineItemIds),
    queryFn: async () => {
      if (lineItemIds.length === 0) return null;
      const response = await axiosInstance.post('api/event-hints/evaluate', { line_item_ids: lineItemIds });
      return response.data.data.suggestion as EventHintSuggestion | null;
    },
    enabled: enabled && lineItemIds.length > 0,
    staleTime: LIST_STALE_TIME_MS,
  });
}

interface CreateEventHintData {
  name: string;
  cel_expression: string;
  prefill_name: string;
  prefill_category_id?: string | null;
  is_active?: boolean;
}

export function useCreateEventHint(): UseMutationResult<EventHint, Error, CreateEventHintData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateEventHintData) => {
      const response = await axiosInstance.post('api/event-hints', data);
      return response.data.data as EventHint;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventHints() });
      // Also invalidate suggestion cache since hints changed
      queryClient.invalidateQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

interface UpdateEventHintData {
  id: string;
  name?: string;
  cel_expression?: string;
  prefill_name?: string;
  prefill_category_id?: string | null;
  is_active?: boolean;
}

export function useUpdateEventHint(): UseMutationResult<EventHint, Error, UpdateEventHintData> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateEventHintData) => {
      const response = await axiosInstance.put(`api/event-hints/${id}`, data);
      return response.data.data as EventHint;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventHints() });
      // Also invalidate suggestion cache since hints changed
      queryClient.invalidateQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

export function useDeleteEventHint(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await axiosInstance.delete(`api/event-hints/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventHints() });
      // Also invalidate suggestion cache since hints changed
      queryClient.invalidateQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

export function useReorderEventHints(): UseMutationResult<void, Error, string[]> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (hintIds: string[]) => {
      await axiosInstance.put('api/event-hints/reorder', { hint_ids: hintIds });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventHints() });
      // Also invalidate suggestion cache since order affects which hint matches first
      queryClient.invalidateQueries({ queryKey: ['eventHintSuggestion'] });
    },
  });
}

interface ValidateCelResult {
  is_valid: boolean;
  error?: string;
}

export function useValidateCelExpression(): UseMutationResult<ValidateCelResult, Error, string> {
  return useMutation({
    mutationFn: async (celExpression: string) => {
      const response = await axiosInstance.post('api/event-hints/validate', { cel_expression: celExpression });
      return response.data.data as ValidateCelResult;
    },
  });
}
