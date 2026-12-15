import userEvent from '@testing-library/user-event';
import React, { useState } from 'react';
import type { LineItemInterface } from "@/hooks/useApi";
import { mockAxiosInstance, mockLineItem, render, screen, waitFor, within } from '../../../utils/test-utils';
import { SplitAndLink } from '../SplitAndLink';

const DAY = 24 * 60 * 60;
const dinner: LineItemInterface = {
    ...mockLineItem, id: 'li_dinner', date: 1_700_000_000, amount: 90, source: 'stripe_api',
    description: 'NOPA SAN FRANCISCO', responsible_party: 'Nopa', payment_method: 'Credit Card',
};
const alexPayback: LineItemInterface = {
    ...mockLineItem, id: 'li_alex', date: dinner.date + DAY, amount: -45, source: 'venmo_api',
    description: 'dinner split', responsible_party: 'Alex', payment_method: 'Venmo',
};
const groceries: LineItemInterface = {
    ...mockLineItem, id: 'li_groceries', date: dinner.date - 10 * DAY, amount: 31.2, source: 'stripe_api',
    description: "TRADER JOE'S", responsible_party: "Trader Joe's", payment_method: 'Credit Card',
};

// SplitAndLink is controlled, so hold the linked ids the way the Inbox form does
function Harness({ lineItems = [dinner, alexPayback, groceries] }: { lineItems?: LineItemInterface[] }) {
    const [linkedIds, setLinkedIds] = useState<string[]>([]);
    return (
        <SplitAndLink
            lineItem={dinner}
            lineItems={lineItems}
            name="Dinner"
            linkedIds={linkedIds}
            onLink={id => setLinkedIds(ids => [...ids, id])}
            onUnlink={id => setLinkedIds(ids => ids.filter(linkedId => linkedId !== id))}
        />
    );
}

describe('SplitAndLink', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/splitwise/current-user') return { data: { data: { id: 1 } } };
            if (url === 'api/splitwise/friends') {
                return { data: { data: [
                    { id: 4, first_name: 'Alex', last_name: '', name: 'Alex', email: null },
                    { id: 5, first_name: 'Jordan', last_name: '', name: 'Jordan', email: null },
                    { id: 6, first_name: 'Sam', last_name: '', name: 'Sam', email: null },
                ] } };
            }
            return { data: { data: [] } };
        });
    });

    it('a suggested payback moves to the linked transactions when linked, and back when unlinked', async () => {
        render(<Harness />);

        const suggestions = screen.getByRole('list', { name: 'Suggested links' });
        expect(suggestions).toHaveTextContent('Alex paid you back half of this');
        await userEvent.click(within(suggestions).getByRole('button', { name: 'Link' }));

        expect(screen.queryByRole('list', { name: 'Suggested links' })).not.toBeInTheDocument();
        await userEvent.click(within(screen.getByRole('list', { name: 'Linked transactions' })).getByRole('button', { name: 'Unlink dinner split' }));

        expect(screen.queryByRole('list', { name: 'Linked transactions' })).not.toBeInTheDocument();
        expect(screen.getByRole('list', { name: 'Suggested links' })).toBeInTheDocument();
    });

    it('a transaction that was not suggested can be found by its amount and linked', async () => {
        render(<Harness />);

        await userEvent.click(screen.getByRole('button', { name: 'Link a transaction' }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Find a transaction to link' }), '31.20');
        const results = screen.getAllByRole('listitem').filter(item => item.textContent?.includes("Trader Joe's"));
        await userEvent.click(within(results[0]).getByRole('button', { name: 'Link' }));

        expect(screen.getByRole('list', { name: 'Linked transactions' })).toHaveTextContent("Trader Joe's");
    });

    it('the split preview rounds like Splitwise, with your friends covering the leftover cent', async () => {
        render(<SplitAndLink lineItem={{ ...dinner, amount: 64.5 }} lineItems={[]} name="Dinner" linkedIds={[]} onLink={jest.fn()} onUnlink={jest.fn()} />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        for (const friend of ['Alex', 'Jordan', 'Sam']) await userEvent.click(await screen.findByRole('button', { name: friend }));

        expect(screen.getByText(/Split 4 ways/)).toHaveTextContent('Split 4 ways: $16.13 each, so they owe you $48.37.');
    });

    it('splitting on Splitwise sends an equal split with the chosen friends and links the imported expense', async () => {
        mockAxiosInstance.post.mockResolvedValue({ data: { data: { id: 7, description: 'Dinner', line_item_id: 'li_splitwise' } } });
        const splitwiseLineItem: LineItemInterface = {
            ...mockLineItem, id: 'li_splitwise', date: dinner.date, amount: -60, source: 'splitwise_api',
            description: 'Dinner', responsible_party: 'Alex Jordan', payment_method: 'Splitwise',
        };
        render(<Harness lineItems={[dinner, splitwiseLineItem]} />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));
        await userEvent.click(screen.getByRole('button', { name: 'Jordan' }));
        expect(screen.getByText(/Split 3 ways/)).toHaveTextContent('Split 3 ways: $30.00 each, so they owe you $60.00.');
        await userEvent.click(screen.getByRole('button', { name: 'Add to Splitwise' }));

        await waitFor(() => expect(screen.getByRole('list', { name: 'Linked transactions' })).toHaveTextContent('Dinner'));
        expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/splitwise/expenses', {
            description: 'Dinner',
            amount: 90,
            friend_ids: [4, 5],
            split_method: 'equal',
            owed_shares: null,
            date: '2023-11-14',
            currency_code: 'USD',
        });
    });

    it('a custom split sends each person\'s amount, including yours, once they add up to the total', async () => {
        mockAxiosInstance.post.mockResolvedValue({ data: { data: { id: 8, description: 'Dinner', line_item_id: null } } });
        render(<Harness lineItems={[dinner]} />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));
        await userEvent.click(screen.getByRole('radio', { name: 'Custom amounts' }));
        await userEvent.type(await screen.findByRole('textbox', { name: 'Your share' }), '30');
        await userEvent.type(screen.getByRole('textbox', { name: 'Alex' }), '50');

        expect(screen.getByText('$10.00 left to assign')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Add to Splitwise' })).toBeDisabled();
        await userEvent.clear(screen.getByRole('textbox', { name: 'Alex' }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Alex' }), '60');
        expect(screen.getByText(/You pay/)).toHaveTextContent('You pay $30.00, so they owe you $60.00.');
        await userEvent.click(screen.getByRole('button', { name: 'Add to Splitwise' }));

        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/splitwise/expenses', {
            description: 'Dinner',
            amount: 90,
            friend_ids: [4],
            split_method: 'custom',
            owed_shares: { '1': 30, '4': 60 },
            date: '2023-11-14',
            currency_code: 'USD',
        }));
    });

    it('the amount and date to split can be changed, and start from every charge linked to this one', async () => {
        mockAxiosInstance.post.mockResolvedValue({ data: { data: { id: 9, description: 'Dinner', line_item_id: null } } });
        const tip: LineItemInterface = { ...groceries, id: 'li_tip', date: dinner.date - DAY, amount: 10, description: 'TIP' };
        render(<Harness lineItems={[dinner, tip]} />);

        await userEvent.click(screen.getByRole('button', { name: 'Link a transaction' }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Find a transaction to link' }), 'tip');
        await userEvent.click(screen.getByRole('button', { name: 'Link' }));
        await userEvent.click(screen.getByRole('button', { name: 'Done' }));
        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));

        expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveValue('100.00');
        expect(screen.getByLabelText('Date')).toHaveValue('2023-11-13');
        await userEvent.clear(screen.getByRole('textbox', { name: 'Amount' }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Amount' }), '80');
        await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));
        await userEvent.click(screen.getByRole('button', { name: 'Add to Splitwise' }));

        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith('api/splitwise/expenses', expect.objectContaining({
            amount: 80, date: '2023-11-13', split_method: 'equal',
        })));
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Add to Splitwise' })).not.toBeInTheDocument());
    });

    it('with the form ready to file, one button adds the split, links it, and files at your share', async () => {
        mockAxiosInstance.post.mockResolvedValue({ data: { data: { id: 10, description: 'Dinner', line_item_id: 'li_splitwise' } } });
        const onLink = jest.fn();
        const onSplit = jest.fn();
        render(<SplitAndLink lineItem={dinner} lineItems={[dinner]} name="Dinner" linkedIds={[]} onLink={onLink} onUnlink={jest.fn()} fileTotal={90} onSplit={onSplit} />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));
        await userEvent.click(screen.getByRole('button', { name: 'Add to Splitwise & file · $45.00' }));

        await waitFor(() => expect(onSplit).toHaveBeenCalledWith('li_splitwise', true));
        expect(onLink).toHaveBeenCalledWith('li_splitwise');
    });

    it('choosing a friend who already paid you back warns before they are charged twice', async () => {
        render(<Harness />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Alex' }));

        expect(screen.getByRole('status')).toHaveTextContent('Alex already paid you back $45.00 on Venmo. Link that payment instead of splitting with Alex again.');
    });

    it('a friend known only by email can be chosen', async () => {
        mockAxiosInstance.get.mockImplementation(async (url: string) => {
            if (url === 'api/splitwise/current-user') return { data: { data: { id: 1 } } };
            if (url === 'api/splitwise/friends') return { data: { data: [{ id: 7, first_name: null, last_name: null, name: 'kim@example.com', email: 'kim@example.com' }] } };
            return { data: { data: [] } };
        });
        render(<Harness />);

        await userEvent.click(screen.getByRole('button', { name: 'Split on Splitwise' }));
        await userEvent.click(await screen.findByRole('button', { name: 'kim@example.com' }));

        expect(screen.getByRole('button', { name: 'kim@example.com' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('the link picker lists likely matches before everything else', async () => {
        render(<Harness />);

        await userEvent.click(screen.getByRole('button', { name: 'Link a transaction' }));

        const items = screen.getAllByRole('listitem').map(item => item.textContent);
        expect(items[0]).toBe('Likely');
        expect(items[1]).toContain('dinner split');
        expect(items[2]).toBe('Everything else');
        expect(items[3]).toContain("Trader Joe's");
        expect(screen.queryByRole('list', { name: 'Suggested links' })).not.toBeInTheDocument();
    });
});
