import type { LineItemFilters, LineItemInterface } from "@/hooks/useApi";

function isAlphanumeric(str: string) {
    return /^[a-zA-Z0-9]+$/.test(str);
}

function removePrefixes(inputString: string) {
    // Define prefixes to remove
    // These are inserted by payment processors or platforms like Square and Toast
    const prefixesToRemove = ["SQ *", "TST* ", "TST*", "SP ", "DD *DOORDASH "];

    // Iterate through prefixes and remove them if found at the start of the string
    for (const prefix of prefixesToRemove) {
        if (inputString.startsWith(prefix)) {
            return inputString.slice(prefix.length);
        }
    }

    // If no matching prefix found, return the original string
    return inputString;
}

function titleCase(str: string) {
    return str
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9&\-\s]/gi, '')
        .split(' ')
        .map(function (word) {
            if (!isAlphanumeric(word)) {
                return word
            }
            return word.replace(word[0], word[0].toUpperCase());
        })
        .join(' ');
}

export default function defaultNameCleanup(str: string) {
    return titleCase(removePrefixes(str))
}

interface SuggestionEvidence {
    source?: string | null;
    matched_hint_name?: string | null;
    source_metadata?: { primary_label?: string; detailed_label?: string | null; selected_count?: number } | null;
}

/** Why a category was suggested, worded the same in the create-event modal and the review list. */
export function formatSuggestionSource(suggestion: SuggestionEvidence): string {
    if (suggestion.source !== 'stripe_personal_finance') {
        return suggestion.matched_hint_name ? `Hint: ${suggestion.matched_hint_name}` : 'Event hint';
    }
    const metadata = suggestion.source_metadata;
    if (metadata?.selected_count) return `Stripe: all ${metadata.selected_count} transactions`;
    // Prefer the detailed label, humanized: "fast_food" → "Fast food".
    const label = metadata?.detailed_label || metadata?.primary_label;
    return label ? `Stripe: ${label.replaceAll('_', ' ').replace(/^./, char => char.toUpperCase())}` : 'Stripe';
}

// Bank descriptions are raw statement text ("UBER *TRIP"), so they lead with the merchant name. Venmo, Splitwise
// and manual descriptions are written by people, so they lead with the description.
export function transactionText(lineItem: Pick<LineItemInterface, "source" | "description" | "responsible_party">) {
    const merchant = lineItem.source === "stripe_api" && lineItem.responsible_party;
    const title = merchant || lineItem.description;
    const detail = merchant ? lineItem.description : lineItem.responsible_party;
    return { title, detail: detail && detail !== title ? detail : "" };
}

export function filterTransactions(
    allLineItems: LineItemInterface[],
    { search, paymentMethod, startDate, endDate }: LineItemFilters
) {
    const words = search.trim().toLowerCase();
    const from = startDate ? Date.parse(startDate) / 1000 : -Infinity;
    const to = endDate ? Date.parse(endDate) / 1000 + 86400 : Infinity;
    return allLineItems.filter(lineItem => {
        return (!words || [lineItem.description, lineItem.responsible_party, Math.abs(lineItem.amount).toFixed(2)].some(field => field?.toLowerCase().includes(words)))
            && (paymentMethod === "All" || lineItem.payment_method === paymentMethod)
            && lineItem.date >= from && lineItem.date < to;
    });
}
