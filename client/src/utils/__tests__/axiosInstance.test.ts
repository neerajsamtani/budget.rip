import axiosInstance from '../axiosInstance';

type Handler = { rejected: (error: unknown) => Promise<unknown> };
const onResponseError = (axiosInstance.interceptors.response as unknown as { handlers: Handler[] }).handlers[0].rejected;

describe('axiosInstance', () => {
    const originalLocation = window.location;

    beforeEach(() => {
        Object.defineProperty(window, 'location', { configurable: true, value: { pathname: '/inbox', href: '/inbox' } });
    });

    afterEach(() => {
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    });

    it('a 401 from the login check leaves navigation to the router instead of reloading the page', async () => {
        const error = { config: { url: 'api/auth/me' }, response: { status: 401 } };

        await expect(onResponseError(error)).rejects.toBe(error);
        expect(window.location.href).toBe('/inbox');
    });

    it('a 401 from any other endpoint sends the user to log in again', async () => {
        const error = { config: { url: 'api/events' }, response: { status: 401 } };

        await expect(onResponseError(error)).rejects.toBe(error);
        expect(window.location.href).toBe('/login');
    });
});
