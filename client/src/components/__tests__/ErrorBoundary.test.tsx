import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import ErrorBoundary from '../ErrorBoundary';

function Broken(): React.ReactElement {
    throw new Error('render failed');
}

const renderApp = () => render(
    <MemoryRouter initialEntries={['/broken']}>
        <Link to="/working">Working page</Link>
        <ErrorBoundary>
            <Routes>
                <Route path="/broken" element={<Broken />} />
                <Route path="/working" element={<p>Working content</p>} />
            </Routes>
        </ErrorBoundary>
    </MemoryRouter>
);

describe('ErrorBoundary', () => {
    // React logs every caught render error; keep the expected one out of the test output
    beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
    afterEach(() => jest.restoreAllMocks());

    it('a page that fails to render shows an error message instead of a blank app', () => {
        renderApp();

        expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on this page.');
        expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Working page' })).toBeInTheDocument();
    });

    it('navigating to another page clears the error', async () => {
        renderApp();

        await userEvent.click(screen.getByRole('link', { name: 'Working page' }));

        expect(screen.getByText('Working content')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});
