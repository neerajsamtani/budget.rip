import type { LineItemInterface } from "@/hooks/useApi";
import { mockLineItem } from "@/utils/test-utils";
import { findRelated } from '../relatedTransactions';

const DAY = 24 * 60 * 60;
const dinner: LineItemInterface = {
    ...mockLineItem, id: 'li_dinner', date: 1_700_000_000, amount: 120, source: 'stripe_api',
    description: 'NOPA SAN FRANCISCO', responsible_party: 'Nopa', payment_method: 'Credit Card',
};
const venmo = (id: string, amount: number, from: string, daysLater = 1): LineItemInterface => ({
    ...mockLineItem, id, date: dinner.date + daysLater * DAY, amount, source: 'venmo_api',
    description: 'dinner', responsible_party: from, payment_method: 'Venmo',
});

describe('findRelated', () => {
    it('a friend paying back half within three days is related', () => {
        const payback = venmo('li_alex', -60, 'Alex');

        expect(findRelated(dinner, [dinner, payback])).toEqual([{ lineItem: payback, reason: 'Alex paid you back half of this' }]);
    });

    it('paybacks from three, four and five way splits are named by their share', () => {
        const reasons = findRelated(dinner, [venmo('a', -40, 'Alex'), venmo('b', -30, 'Sam'), venmo('c', -24, 'Jordan'), venmo('d', -90, 'Priya')])
            .map(related => related.reason);

        expect(reasons).toEqual([
            'Alex paid you back a third of this',
            'Sam paid you back a quarter of this',
            'Jordan paid you back a fifth of this',
            'Priya paid you back three quarters of this',
        ]);
    });

    it('amounts that are not a share of the charge, money moving the same way, and transactions over three days apart are not related', () => {
        const candidates = [venmo('odd', -47, 'Alex'), venmo('same_way', 60, 'Alex'), venmo('late', -60, 'Alex', 4)];

        expect(findRelated(dinner, candidates)).toEqual([]);
    });

    it('between two bank accounts only the same amount is related, as a transfer', () => {
        const transfer = { ...dinner, id: 'li_transfer', amount: -120, payment_method: 'Checking', description: 'PAYMENT THANK YOU' };
        const bankShare = { ...transfer, id: 'li_share', amount: -60 };

        expect(findRelated(dinner, [transfer, bankShare])).toEqual([{ lineItem: transfer, reason: 'Same amount moved into Checking' }]);
    });

    it('a payback suggests the charge it belongs to', () => {
        const payback = venmo('li_alex', -40, 'Alex');

        expect(findRelated(payback, [dinner])).toEqual([{ lineItem: dinner, reason: 'This is a third of your Nopa charge' }]);
    });
});
