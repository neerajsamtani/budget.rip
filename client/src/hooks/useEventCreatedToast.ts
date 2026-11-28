import { LineItemInterface } from "../contexts/LineItemsContext";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";
import { CategoryOption, useCreateEventHint } from "./useApi";

/**
 * Confirms a new event. When the user corrected what the app suggested for a single bank transaction, it also
 * offers an event hint so that merchant's future transactions are suggested the same way. Venmo and Splitwise
 * parties are people and a group has no single merchant, so a rule from those would rarely be right.
 */
export function useEventCreatedToast() {
    const createHint = useCreateEventHint();

    return (name: string, lineItems: Pick<LineItemInterface, "source" | "responsible_party">[], category: CategoryOption | undefined, corrected: boolean) => {
        const merchant = lineItems.length === 1 && lineItems[0].source === "stripe_api" ? lineItems[0].responsible_party : "";
        if (!corrected || !merchant || !category) {
            showSuccessToast(name, "Created Event");
            return;
        }

        const createRule = async () => {
            try {
                await createHint.mutateAsync({
                    name: merchant,
                    cel_expression: `responsible_party == ${JSON.stringify(merchant)}`,
                    prefill_name: name,
                    prefill_category_id: category.id,
                });
                showSuccessToast(`Future ${merchant} transactions will be suggested as ${name} in ${category.name}`, "Rule created");
            } catch (error) {
                showErrorToast(error);
            }
        };
        showSuccessToast(`${name} in ${category.name}. Always file ${merchant} this way?`, "Created Event", {
            label: "Create rule",
            onClick: () => void createRule(),
        });
    };
}
