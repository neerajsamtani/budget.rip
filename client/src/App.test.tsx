// Mock axios instance before any imports
jest.mock('./utils/axiosInstance', () => {
    return {
        __esModule: true,
        default: {
            get: jest.fn(),
            post: jest.fn(),
            put: jest.fn(),
            delete: jest.fn(),
            patch: jest.fn(),
            defaults: {
                headers: {
                    common: {}
                }
            },
            interceptors: {
                request: { use: jest.fn() },
                response: { use: jest.fn() }
            }
        }
    };
});

import { render } from '@testing-library/react';
import React from 'react';
import App from './App';
import { createTestQueryClient, fireEvent, screen, waitFor, within } from './utils/test-utils';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './contexts/AuthContext';

// Wrapper for rendering App component with QueryClientProvider and AuthProvider
const renderApp = () => {
    const queryClient = createTestQueryClient();
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
                <App />
            </AuthProvider>
        </QueryClientProvider>
    );
};

// Use whatwg-url for a proper URL polyfill in jsdom/react-router tests
if (typeof global.URL === 'undefined' || typeof global.URL.prototype === 'undefined') {
    global.URL = require('whatwg-url').URL;
}
// Mock createObjectURL and revokeObjectURL if not present
if (!global.URL.createObjectURL) {
    global.URL.createObjectURL = jest.fn();
}
if (!global.URL.revokeObjectURL) {
    global.URL.revokeObjectURL = jest.fn();
}

// Mock recharts to avoid SVG rendering issues in jsdom
jest.mock('recharts', () => {
    const Original = jest.requireActual('recharts');
    return {
        ...Original,
        ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
        BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
        LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
        Bar: () => null,
        Line: () => null,
        XAxis: () => null,
        YAxis: () => null,
        CartesianGrid: () => null,
        Tooltip: () => null,
        Cell: () => null,
    };
});

// Mock Sonner toast
interface ToasterProps {
    closeButton?: boolean;
    position?: string;
    richColors?: boolean;
}

const mockToaster = jest.fn((_props?: ToasterProps) => <div data-testid="toaster" />);
jest.mock('sonner', () => {
    const mockToast = jest.fn();
    return {
        toast: Object.assign(mockToast, {
            success: jest.fn(),
            error: jest.fn(),
            info: jest.fn(),
            warning: jest.fn(),
        }),
        Toaster: (props: ToasterProps) => {
            mockToaster(props);
            return <div data-testid="toaster" />;
        },
    };
});

// Mock the LineItemsContext
jest.mock('./contexts/LineItemsContext', () => {
    return {
        useLineItems: jest.fn(() => ({ lineItems: [], isPending: false })),
        useLineItemsDispatch: jest.fn(),
    };
});

// Mock Stripe
jest.mock('@stripe/stripe-js', () => ({
    loadStripe: jest.fn(() => Promise.resolve({})),
}));

const { useLineItems, useLineItemsDispatch } = require('./contexts/LineItemsContext');
const mockUseLineItems = useLineItems as jest.MockedFunction<typeof useLineItems>;
const mockUseLineItemsDispatch = useLineItemsDispatch as jest.MockedFunction<typeof useLineItemsDispatch>;

const mockDispatch = jest.fn();

describe('App', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.history.replaceState({}, '', '/');
        mockToaster.mockClear();
        process.env.VITE_API_ENDPOINT = 'http://localhost:5000/';
        process.env.VITE_STRIPE_PUBLIC_KEY = 'test_stripe_key';
        mockUseLineItemsDispatch.mockReturnValue(mockDispatch);
        mockUseLineItems.mockReturnValue({ lineItems: [], isPending: false });

        // Reset and configure axios mock properly
        const mockAxiosInstance = require('./utils/axiosInstance').default;
        mockAxiosInstance.get.mockReset();
        mockAxiosInstance.post.mockReset();
        mockAxiosInstance.put.mockReset();
        mockAxiosInstance.delete.mockReset();
        mockAxiosInstance.patch.mockReset();

        // Mock GET requests - return authenticated user for api/auth/me
        // Most tests expect to see the authenticated UI (nav links, refresh button, etc.)
        mockAxiosInstance.get.mockImplementation((url: string) => {
            if (url.includes('api/auth/me')) {
                return Promise.resolve({
                    data: {
                        id: 'user_123',
                        email: 'test@example.com',
                        first_name: 'Test',
                        last_name: 'User',
                    }
                });
            }
            return Promise.resolve({ data: { data: [] } });
        });
        // Ensure all POST requests return a resolved promise by default
        mockAxiosInstance.post.mockResolvedValue({ data: { success: true } });
        // Ensure all PUT requests return a resolved promise by default
        mockAxiosInstance.put.mockResolvedValue({ data: { success: true } });
        // Ensure all DELETE requests return a resolved promise by default
        mockAxiosInstance.delete.mockResolvedValue({ data: { success: true } });
        // Ensure all PATCH requests return a resolved promise by default
        mockAxiosInstance.patch.mockResolvedValue({ data: { success: true } });
    });

    // The sidebar (desktop) and tab bar (phones) are both in the DOM; CSS shows one per screen size
    const mainNavigations = () => screen.getAllByRole('navigation', { name: 'Main' });
    const syncButton = async () => (await screen.findAllByRole('button', { name: 'Sync accounts' }))[0];

    describe('Navigation', () => {
        it('both navigations link to Inbox, Spending and Accounts, and the tab bar also to Settings', async () => {
            renderApp();

            await screen.findAllByRole('button', { name: 'Sync accounts' });
            const [sidebar, tabBar] = mainNavigations();
            expect(within(sidebar).getAllByRole('link').map(link => link.textContent)).toEqual(['Inbox', 'Spending', 'Accounts']);
            expect(within(tabBar).getAllByRole('link').map(link => link.textContent)).toEqual(['Inbox', 'Spending', 'Accounts', 'Settings']);
            expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
        });

        it('the inbox link shows how many transactions are left to file', async () => {
            const lineItem = { date: 1640995200, payment_method: 'credit_card', description: 'Test', responsible_party: 'Store', amount: 5 };
            mockUseLineItems.mockReturnValue({ lineItems: [{ ...lineItem, id: '1' }, { ...lineItem, id: '2' }], isPending: false });
            renderApp();

            await screen.findAllByRole('button', { name: 'Sync accounts' });
            const [sidebar] = mainNavigations();
            expect(within(sidebar).getByRole('link', { name: 'Inbox 2' })).toHaveAttribute('href', '/inbox');
        });

        it('spending is the home screen and the current destination is marked', async () => {
            renderApp();

            await screen.findAllByRole('button', { name: 'Sync accounts' });
            const [sidebar] = mainNavigations();
            expect(within(sidebar).getByRole('link', { name: 'Spending' })).toHaveAttribute('aria-current', 'page');

            fireEvent.click(within(sidebar).getByRole('link', { name: 'Accounts' }));
            expect(within(sidebar).getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');
            expect(within(sidebar).getByRole('link', { name: 'Spending' })).not.toHaveAttribute('aria-current');
        });

        it('toaster is configured with close button enabled', () => {
            renderApp();

            expect(mockToaster).toHaveBeenCalledWith(expect.objectContaining({ closeButton: true, position: 'top-right', richColors: true }));
        });
    });

    describe('Syncing accounts', () => {
        it('syncing refreshes every source, replaces the inbox and confirms', async () => {
            const lineItems = [{ id: '1', date: 1640995200, payment_method: 'credit_card', description: 'Test', responsible_party: 'Store', amount: 50 }];
            const mockAxiosInstance = require('./utils/axiosInstance').default;
            const { toast } = require('sonner');
            mockAxiosInstance.post.mockResolvedValueOnce({ data: { data: lineItems } });
            renderApp();

            fireEvent.click(await syncButton());

            await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith({ type: 'populate_line_items', fetchedLineItems: lineItems }));
            expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/refresh/all');
            expect(toast.success).toHaveBeenCalledWith('Synced', { description: 'Everything is up to date', action: undefined, duration: 3500 });
        });

        it('the sync button shows progress until the sync finishes', async () => {
            let finish: (value: unknown) => void = () => {};
            const mockAxiosInstance = require('./utils/axiosInstance').default;
            mockAxiosInstance.post.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
            renderApp();

            const button = await syncButton();
            fireEvent.click(button);

            await waitFor(() => expect(button).toBeDisabled());
            expect(button).toHaveTextContent('Syncing…');
            finish({ data: { data: [] } });
            await waitFor(() => expect(button).toBeEnabled());
        });

        it('a failed sync shows the error', async () => {
            const mockAxiosInstance = require('./utils/axiosInstance').default;
            const { toast } = require('sonner');
            mockAxiosInstance.post.mockRejectedValueOnce(new Error('API Error'));
            renderApp();

            fireEvent.click(await syncButton());

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Error', { description: 'API Error', duration: 3500 }));
        });
    });
});
