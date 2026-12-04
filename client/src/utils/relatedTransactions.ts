import { LineItemInterface } from "../contexts/LineItemsContext";
import { transactionText } from "./stringHelpers";

const DAY_SECONDS = 24 * 60 * 60;

// The shares a friend pays back when a bill is split up to six ways, largest first so "all" wins over near misses
const SHARES: [number, string][] = [
    [1, "all"], [5 / 6, "five sixths"], [4 / 5, "four fifths"], [3 / 4, "three quarters"], [2 / 3, "two thirds"],
    [1 / 2, "half"], [1 / 3, "a third"], [1 / 4, "a quarter"], [1 / 5, "a fifth"], [1 / 6, "a sixth"],
];

export interface RelatedTransaction {
    lineItem: LineItemInterface;
    reason: string;
}

function shareName(ratio: number) {
    return SHARES.find(([share]) => Math.abs(ratio - share) <= share * 0.015)?.[1];
}

/**
 * Transactions that are probably part of the same expense: money moving the other way within a few days for a
 * share of the amount, such as friends paying back their part of a split bill. Only "all" is allowed between two
 * bank transactions, since that is a transfer between your own accounts rather than a split.
 */
export function findRelated(lineItem: LineItemInterface, candidates: LineItemInterface[]): RelatedTransaction[] {
    const [charge, payback] = lineItem.amount > 0 ? [lineItem, null] : [null, lineItem];
    return candidates.flatMap(other => {
        if (other.id === lineItem.id || Math.sign(other.amount) === Math.sign(lineItem.amount)) return [];
        if (Math.abs(other.date - lineItem.date) > 3 * DAY_SECONDS) return [];

        const share = shareName(Math.abs((payback ?? other).amount) / Math.abs((charge ?? other).amount));
        const bothBank = other.source === "stripe_api" && lineItem.source === "stripe_api";
        if (!share || (bothBank && share !== "all")) return [];

        const who = other.source === "stripe_api" ? transactionText(other).title : other.responsible_party || transactionText(other).title;
        const reason = bothBank
            ? `Same amount moved ${other.amount < 0 ? "into" : "out of"} ${other.payment_method}`
            : other.amount < 0
                ? `${who} paid you back ${share} of this`
                : `This is ${share} of your ${who} charge`;
        return [{ lineItem: other, reason }];
    });
}
