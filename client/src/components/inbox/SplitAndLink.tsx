import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { Link2, Search, Users, X } from "lucide-react";
import { DateTime } from "luxon";
import React, { useId, useMemo, useState } from "react";
import { LineItemInterface } from "../../contexts/LineItemsContext";
import { useCreateSplitwiseExpense, useSplitwiseFriends } from "../../hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "../../utils/formatters";
import { findRelated } from "../../utils/relatedTransactions";
import { transactionText } from "../../utils/stringHelpers";
import { showErrorToast, showSuccessToast } from "../../utils/toast-helpers";
import { Money } from "../Money";

interface SplitAndLinkProps {
    lineItem: LineItemInterface;
    lineItems: LineItemInterface[];
    name: string;
    linkedIds: string[];
    onLink: (id: string) => void;
    onUnlink: (id: string) => void;
}

function TransactionRow({ lineItem, label, action }: { lineItem: LineItemInterface; label?: string; action: React.ReactNode }) {
    const { title } = transactionText(lineItem);
    return (
        <li className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{label ?? title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                    {label ? `${title} · ` : ""}{lineItem.payment_method} · {DateFormatter.format(lineItem.date * 1000)}
                </span>
            </span>
            <Money amount={lineItem.amount} className="text-sm" />
            {action}
        </li>
    );
}

function LinkPicker({ lineItem, lineItems, linkedIds, onLink, onClose }: Omit<SplitAndLinkProps, "name" | "onUnlink"> & { onClose: () => void }) {
    const [query, setQuery] = useState("");
    const searchId = useId();
    // Nearest in time first, since the rest of a split usually lands within days of the charge
    const candidates = useMemo(() => {
        const words = query.trim().toLowerCase();
        return lineItems
            .filter(other => other.id !== lineItem.id && !linkedIds.includes(other.id))
            .filter(other => !words || [other.description, other.responsible_party, other.payment_method, Math.abs(other.amount).toFixed(2)]
                .some(field => field?.toLowerCase().includes(words)))
            .sort((a, b) => Math.abs(a.date - lineItem.date) - Math.abs(b.date - lineItem.date))
            .slice(0, 30);
    }, [query, lineItems, lineItem, linkedIds]);

    return (
        <div className="rounded-lg border">
            <div className="flex items-center gap-2 border-b px-3">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <Label htmlFor={searchId} className="sr-only">Find a transaction to link</Label>
                <input
                    id={searchId}
                    autoFocus
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder="Search by name, person or amount"
                    className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                />
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>Done</Button>
            </div>
            <ul className="max-h-72 divide-y overflow-y-auto">
                {candidates.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No other transactions match</li>}
                {candidates.map(other => (
                    <TransactionRow
                        key={other.id}
                        lineItem={other}
                        action={<Button type="button" variant="outline" size="sm" onClick={() => onLink(other.id)}>Link</Button>}
                    />
                ))}
            </ul>
        </div>
    );
}

function SplitwisePanel({ lineItem, name, onCreated, onClose }: { lineItem: LineItemInterface; name: string; onCreated: (lineItemId: string | null | undefined) => void; onClose: () => void }) {
    const [description, setDescription] = useState(name);
    const [friendIds, setFriendIds] = useState<number[]>([]);
    const descriptionId = useId();
    const { data: friends = [], isPending: friendsPending, isError: friendsError } = useSplitwiseFriends(true);
    const createExpense = useCreateSplitwiseExpense();

    const ways = friendIds.length + 1;
    // Mirrors the server's equal split: shares round half up to the cent and the last friend absorbs the remainder,
    // so you (listed first) pay the rounded share and your friends owe the rest
    const amountCents = Math.round(lineItem.amount * 100);
    const share = Math.round(amountCents / ways) / 100;
    const owed = (amountCents - share * 100) / 100;

    const create = async () => {
        try {
            const expense = await createExpense.mutateAsync({
                description: description.trim(),
                amount: Number(lineItem.amount.toFixed(2)),
                friend_ids: friendIds,
                split_method: "equal",
                owed_shares: null,
                date: DateTime.fromSeconds(lineItem.date, { zone: "utc" }).toISODate() ?? undefined,
                currency_code: "USD",
            });
            onCreated(expense.line_item_id);
        } catch (error) {
            showErrorToast(error);
        }
    };

    return (
        <div className="space-y-4 rounded-lg border p-4">
            <div className="space-y-1.5">
                <Label htmlFor={descriptionId} className="text-sm text-muted-foreground">Splitwise description</Label>
                <Input id={descriptionId} value={description} onChange={event => setDescription(event.target.value)} className="h-10 text-base" />
            </div>
            <fieldset>
                <legend className="mb-2 text-sm text-muted-foreground">Split equally with</legend>
                {friendsPending ? <Spinner size="sm" /> : friendsError ? (
                    <p className="text-sm text-destructive">Splitwise friends couldn't be loaded</p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {friends.map(friend => {
                            const selected = friendIds.includes(friend.id);
                            return (
                                <button
                                    key={friend.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setFriendIds(ids => selected ? ids.filter(id => id !== friend.id) : [...ids, friend.id])}
                                    className={cn(
                                        "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                                        selected ? "border-foreground bg-foreground text-white" : "bg-white text-foreground hover:border-gray-400"
                                    )}
                                >
                                    {friend.first_name}
                                </button>
                            );
                        })}
                    </div>
                )}
            </fieldset>
            <p className="text-sm text-muted-foreground" aria-live="polite">
                {friendIds.length === 0
                    ? "Choose who you split it with."
                    : <>Split {ways} ways: <span className="font-medium text-foreground">{CurrencyFormatter.format(share)}</span> each, so they owe you <span className="font-medium text-foreground">{CurrencyFormatter.format(owed)}</span>.</>}
            </p>
            <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
                <Button type="button" size="sm" onClick={() => void create()} disabled={friendIds.length === 0 || !description.trim() || createExpense.isPending}>
                    {createExpense.isPending ? <Spinner size="sm" /> : "Add to Splitwise"}
                </Button>
            </div>
        </div>
    );
}

/**
 * Everything that makes an expense cost less than the charge: paybacks we spotted, transactions linked by hand, and
 * a Splitwise expense created on the spot. Linked transactions are filed together as one expense.
 */
export function SplitAndLink({ lineItem, lineItems, name, linkedIds, onLink, onUnlink }: SplitAndLinkProps) {
    const [panel, setPanel] = useState<"splitwise" | "link" | null>(null);
    const linked = lineItems.filter(other => linkedIds.includes(other.id));
    const suggestions = useMemo(
        () => findRelated(lineItem, lineItems).filter(related => !linkedIds.includes(related.lineItem.id)),
        [lineItem, lineItems, linkedIds]
    );

    return (
        <section aria-label="Split and link" className="space-y-3">
            <p className="text-sm text-muted-foreground">Split & link</p>
            <div className="grid grid-cols-2 gap-2">
                {lineItem.amount > 0 && (
                    <Button type="button" variant="outline" size="sm" aria-expanded={panel === "splitwise"} onClick={() => setPanel(panel === "splitwise" ? null : "splitwise")}>
                        <Users className="h-4 w-4" /> Split on Splitwise
                    </Button>
                )}
                <Button type="button" variant="outline" size="sm" aria-expanded={panel === "link"} onClick={() => setPanel(panel === "link" ? null : "link")}>
                    <Link2 className="h-4 w-4" /> Link a transaction
                </Button>
            </div>

            {panel === "splitwise" && (
                <SplitwisePanel
                    lineItem={lineItem}
                    name={name}
                    onClose={() => setPanel(null)}
                    onCreated={lineItemId => {
                        setPanel(null);
                        if (lineItemId) {
                            onLink(lineItemId);
                            showSuccessToast("Linked to this expense, so it counts only your share", "Added to Splitwise");
                        } else {
                            showSuccessToast("It will appear after the next sync, ready to link", "Added to Splitwise");
                        }
                    }}
                />
            )}
            {panel === "link" && <LinkPicker lineItem={lineItem} lineItems={lineItems} linkedIds={linkedIds} onLink={onLink} onClose={() => setPanel(null)} />}

            {linked.length > 0 && (
                <ul aria-label="Linked transactions" className="divide-y rounded-lg border bg-[#F8FAFC]">
                    {linked.map(other => (
                        <TransactionRow
                            key={other.id}
                            lineItem={other}
                            action={(
                                <button type="button" aria-label={`Unlink ${transactionText(other).title}`} onClick={() => onUnlink(other.id)} className="rounded-full p-1 text-muted-foreground hover:bg-gray-200 hover:text-foreground">
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                        />
                    ))}
                </ul>
            )}
            {suggestions.length > 0 && (
                <ul aria-label="Suggested links" className="divide-y rounded-lg border border-dashed">
                    {suggestions.map(({ lineItem: other, reason }) => (
                        <TransactionRow
                            key={other.id}
                            lineItem={other}
                            label={reason}
                            action={<Button type="button" variant="outline" size="sm" onClick={() => onLink(other.id)}>Link</Button>}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
}
