import userEvent from "@testing-library/user-event";
import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mockAxiosInstance, mockLineItem, render } from "@/utils/test-utils";
import { LineItemInterface } from "@/hooks/useApi";
import { showFiledToast } from "@/utils/filingToast";
import { showErrorToast } from "@/utils/toast-helpers";
import InboxFilingList from "../InboxFilingList";

jest.mock("@/utils/filingToast", () => ({ showFiledToast: jest.fn() }));
jest.mock("@/utils/toast-helpers", () => ({ showErrorToast: jest.fn() }));

const mockShowFiledToast = showFiledToast as jest.Mock;
const mockShowErrorToast = showErrorToast as jest.Mock;

const renderSource = () => <span aria-hidden="true" className="h-9 w-9" />;
const sourceLine = () => "Credit Card";
const stripeSuggestion = {
    id: "es_dinner",
    name: "Nopa",
    category_id: "cat_dining",
    category: "Dining",
    matched_hint_name: null,
    source: "stripe_personal_finance" as const,
    source_metadata: { confidence_level: "high" },
};
const ruleSuggestion = {
    ...stripeSuggestion,
    id: "es_rule",
    source: "event_hint" as const,
    active_hint_id: "eh_dining",
    matched_hint_name: "Dining places",
    source_metadata: {},
};

function lineItem(id: string, event_suggestion: LineItemInterface["event_suggestion"] = stripeSuggestion, title = id): LineItemInterface {
    return {
        ...mockLineItem,
        id,
        date: 1_700_000_000,
        amount: 12.5,
        source: "stripe_api",
        description: title,
        responsible_party: title,
        payment_method: "Credit Card",
        event_suggestion,
    };
}

function mount(lineItems: LineItemInterface[], onSelect = jest.fn(), selectedId?: string) {
    return render(
        <InboxFilingList
            lineItems={lineItems}
            selectedId={selectedId}
            onSelect={onSelect}
            renderSource={renderSource}
            sourceLine={sourceLine}
        />,
    );
}

describe("InboxFilingList", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAxiosInstance.get.mockResolvedValue({ data: { data: [] } });
        mockAxiosInstance.post.mockImplementation(async (url: string) => {
            if (url.startsWith("api/event-suggestions/") && url.endsWith("/accept")) {
                const suggestionId = url.split("/").at(-2)!;
                const lineItemId = suggestionId.replace("es_", "li_");
                return { data: { data: {
                    id: `evt_${lineItemId}`,
                    name: "Nopa",
                    category: "Dining",
                    amount: 12.5,
                    date: 1_700_000_000,
                    line_items: [lineItemId],
                    tags: [],
                    is_duplicate_transaction: false,
                } } };
            }
            if (url === "api/events") return { data: { data: { id: "evt_group" } } };
            return { data: { data: [] } };
        });
    });

    it("files a high-confidence suggestion from its explicit row action", async () => {
        mount([lineItem("li_dinner")]);

        expect(screen.getByText("Swipe left to review · swipe right to file a suggestion")).toBeInTheDocument();
        expect(screen.getByText("File")).toBeInTheDocument();
        await userEvent.click(await screen.findByRole("button", { name: "File li_dinner as Nopa · Dining" }));

        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith("api/event-suggestions/es_dinner/accept", {
            name: "Nopa",
            category_id: "cat_dining",
        }));
        expect(mockShowFiledToast).toHaveBeenCalledWith("Nopa · Dining", expect.any(Function));
    });

    it("keeps quick filing unavailable for a low-confidence Stripe suggestion", () => {
        mount([lineItem("li_low", { ...stripeSuggestion, source_metadata: { confidence_level: "medium" } })]);

        expect(screen.queryByRole("button", { name: /File .* as / })).not.toBeInTheDocument();
    });

    it("does not lose the selected desktop draft to a quick action", () => {
        mount([lineItem("li_dinner")], jest.fn(), "li_dinner");

        expect(screen.queryByRole("button", { name: /File .* as / })).not.toBeInTheDocument();
    });

    it("ignores a vertical touch movement and opens review on a left swipe", async () => {
        const onSelect = jest.fn();
        mount([lineItem("li_dinner")], onSelect);
        const row = (await screen.findByText("li_dinner")).closest("li")!;
        const touchPointer = (type: "pointerdown" | "pointerup", x: number, y: number) => {
            const event = new Event(type, { bubbles: true });
            Object.defineProperties(event, {
                pointerType: { value: "touch" },
                clientX: { value: x },
                clientY: { value: y },
            });
            fireEvent(row, event);
        };

        touchPointer("pointerdown", 220, 80);
        touchPointer("pointerup", 223, 180);
        expect(onSelect).not.toHaveBeenCalled();

        touchPointer("pointerdown", 220, 80);
        touchPointer("pointerup", 110, 85);
        expect(onSelect).toHaveBeenCalledWith("li_dinner");
    });

    it("files an eligible suggestion with a right swipe", async () => {
        mount([lineItem("li_dinner")]);
        const row = (await screen.findByText("li_dinner")).closest("li")!;
        const touchPointer = (type: "pointerdown" | "pointerup", x: number, y: number) => {
            const event = new Event(type, { bubbles: true });
            Object.defineProperties(event, {
                pointerType: { value: "touch" },
                clientX: { value: x },
                clientY: { value: y },
            });
            fireEvent(row, event);
        };

        touchPointer("pointerdown", 100, 80);
        touchPointer("pointerup", 205, 85);

        await waitFor(() => expect(mockAxiosInstance.post).toHaveBeenCalledWith("api/event-suggestions/es_dinner/accept", {
            name: "Nopa",
            category_id: "cat_dining",
        }));
    });

    it("files only after review confirms transactions that resolve to the same user rule", async () => {
        mount([
            lineItem("li_one", { ...ruleSuggestion, id: "es_one" }, "Cafe One"),
            lineItem("li_two", { ...ruleSuggestion, id: "es_two" }, "Cafe Two"),
        ]);

        await userEvent.click(await screen.findByRole("button", { name: /Review 2 together/ }));
        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveTextContent("Cafe One");
        expect(dialog).toHaveTextContent("Cafe Two");
        expect(dialog).toHaveTextContent("Each transaction will be filed separately on its original date");
        expect(mockAxiosInstance.post).not.toHaveBeenCalledWith("api/event-suggestions/es_one/accept", expect.anything());

        await userEvent.click(within(dialog).getByRole("button", { name: "File 2 together" }));

        await waitFor(() => {
            expect(mockAxiosInstance.post).toHaveBeenCalledWith("api/event-suggestions/es_one/accept", { name: "Nopa", category_id: "cat_dining" });
            expect(mockAxiosInstance.post).toHaveBeenCalledWith("api/event-suggestions/es_two/accept", { name: "Nopa", category_id: "cat_dining" });
        });
        expect(mockShowFiledToast).toHaveBeenCalledWith("2 of 2 · Nopa", expect.any(Function));
    });

    it("does not group user hints with different rule IDs", async () => {
        mount([
            lineItem("li_one", { ...ruleSuggestion, active_hint_id: "eh_one" }),
            lineItem("li_two", { ...ruleSuggestion, active_hint_id: "eh_two" }),
        ]);

        expect(screen.queryByRole("button", { name: /Review .* together/ })).not.toBeInTheDocument();
    });

    it("reports partial group filing and can undo only the event that succeeded", async () => {
        mockAxiosInstance.post.mockImplementation(async (url: string) => {
            if (url.endsWith("es_two/accept")) throw new Error("Network Error");
            if (url.endsWith("/accept")) return { data: { data: {
                id: "evt_li_one", name: "Nopa", category: "Dining", amount: 12.5, date: 1_700_000_000,
                line_items: ["li_one"], tags: [], is_duplicate_transaction: false,
            } } };
            return { data: { data: [] } };
        });
        mockAxiosInstance.delete.mockResolvedValue(undefined);
        mount([
            lineItem("li_one", { ...ruleSuggestion, id: "es_one" }, "Cafe One"),
            lineItem("li_two", { ...ruleSuggestion, id: "es_two" }, "Cafe Two"),
        ]);

        await userEvent.click(await screen.findByRole("button", { name: /Review 2 together/ }));
        await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "File 2 together" }));

        await waitFor(() => expect(mockShowErrorToast).toHaveBeenCalledWith(expect.any(Error), "Filed 1 of 2"));
        expect(mockShowFiledToast).toHaveBeenCalledWith("1 of 2 · Nopa", expect.any(Function));
        await act(async () => mockShowFiledToast.mock.calls[0][1]());
        await waitFor(() => expect(mockAxiosInstance.delete).toHaveBeenCalledWith("api/events/evt_li_one"));
    });

    it("leaves a suggestion available when accepting it fails", async () => {
        mockAxiosInstance.post.mockRejectedValueOnce(new Error("Network Error"));
        mount([lineItem("li_dinner")]);

        await userEvent.click(await screen.findByRole("button", { name: "File li_dinner as Nopa · Dining" }));

        await waitFor(() => expect(mockShowErrorToast).toHaveBeenCalledWith(expect.any(Error), "Couldn’t file suggestion"));
        expect(screen.getByText("li_dinner")).toBeInTheDocument();
        expect(mockShowFiledToast).not.toHaveBeenCalled();
    });
});
