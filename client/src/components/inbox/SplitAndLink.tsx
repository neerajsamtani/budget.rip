import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { Link2, Search, Users, X } from "lucide-react";
import { DateTime } from "luxon";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { LineItemInterface, SplitwiseFriend, useCreateSplitwiseExpense, useSplitwiseCurrentUser, useSplitwiseFriends } from "../../hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "../../utils/formatters";
import { parseMoneyToCents } from "../../utils/money";
import { findRelated } from "../../utils/relatedTransactions";
import { transactionText } from "../../utils/stringHelpers";
import { showErrorToast, showSuccessToast } from "../../utils/toast-helpers";
import { ExcludeFromTotal } from "../ExcludeFromTotal";
import { Money } from "../Money";

interface SplitAndLinkProps {
    lineItem: LineItemInterface;
    lineItems: LineItemInterface[];
    name: string;
    linkedIds: string[];
    excluded?: string[];
    setExcluded?: React.Dispatch<React.SetStateAction<string[]>>;
    onLink: (id: string) => void;
    onUnlink: (id: string) => void;
    // What File would record once a Splitwise split is added, when the form is ready to file; enables "Add & file"
    fileTotal?: number;
    // A Splitwise expense was created and linked; andFile when the user chose to file along with it
    onSplit?: (lineItemId: string, andFile: boolean) => void;
    onSplitOpenChange?: (open: boolean) => void;
}

const DAY_SECONDS = 24 * 60 * 60;

function TransactionRow({ lineItem, label, action, children }: { children?: React.ReactNode; lineItem: LineItemInterface; label?: string; action: React.ReactNode }) {
    const { title } = transactionText(lineItem);
    return (
        <li className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{label ?? title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                    {label ? `${title} · ` : ""}{lineItem.payment_method} · {DateFormatter.format(lineItem.date * 1000)}
                </span>
                {children}
            </span>
            <Money amount={lineItem.amount} className="text-sm" />
            {action}
        </li>
    );
}

function LinkPicker({ lineItem, lineItems, linkedIds, onLink, onClose }: Omit<SplitAndLinkProps, "name" | "onUnlink"> & { onClose: () => void }) {
    const [query, setQuery] = useState("");
    const searchId = useId();
    // Likely matches first: a share of the amount, or money moving the other way from a person within a week.
    // Then everything else, nearest in time first, since the rest of a split usually lands within days.
    const { likely, others } = useMemo(() => {
        const words = query.trim().toLowerCase();
        const related = new Set(findRelated(lineItem, lineItems).map(match => match.lineItem.id));
        const isLikely = (other: LineItemInterface) => related.has(other.id) || (
            other.source !== "stripe_api" && Math.sign(other.amount) !== Math.sign(lineItem.amount) && Math.abs(other.date - lineItem.date) <= 7 * DAY_SECONDS
        );
        const matches = lineItems
            .filter(other => other.id !== lineItem.id && !linkedIds.includes(other.id))
            .filter(other => !words || [other.description, other.responsible_party, other.payment_method, Math.abs(other.amount).toFixed(2)]
                .some(field => field?.toLowerCase().includes(words)))
            .sort((a, b) => Math.abs(a.date - lineItem.date) - Math.abs(b.date - lineItem.date));
        return { likely: matches.filter(isLikely), others: matches.filter(other => !isLikely(other)).slice(0, 30) };
    }, [query, lineItems, lineItem, linkedIds]);
    const row = (other: LineItemInterface) => (
        <TransactionRow
            key={other.id}
            lineItem={other}
            action={<Button type="button" variant="outline" size="sm" onClick={() => onLink(other.id)}>Link</Button>}
        />
    );
    const heading = (text: string) => <li className="bg-gray-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{text}</li>;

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
                    placeholder="Name, person or amount"
                    className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                />
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>Done</Button>
            </div>
            <ul className="max-h-72 divide-y overflow-y-auto">
                {likely.length + others.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No other transactions match</li>}
                {likely.length > 0 && <>{heading("Likely")}{likely.map(row)}</>}
                {others.length > 0 && <>{likely.length > 0 && heading("Everything else")}{others.map(row)}</>}
            </ul>
        </div>
    );
}

interface SplitwisePanelProps {
    // The charges being split: this transaction plus any charges linked to it
    charges: LineItemInterface[];
    // Money already paid back, so we can warn before splitting with someone who has settled up
    paybacks: LineItemInterface[];
    name: string;
    fileTotal?: number;
    onCreated: (lineItemId: string | null | undefined, andFile: boolean) => void;
    onClose: () => void;
}

// Splitwise friends known only by email have no first name
const friendName = (friend: SplitwiseFriend) => friend.first_name ?? friend.name;

function SplitwisePanel({ charges, paybacks, name, fileTotal, onCreated, onClose }: SplitwisePanelProps) {
    const chargedTotal = charges.reduce((sum, charge) => sum + charge.amount, 0);
    const [description, setDescription] = useState(name);
    const [amount, setAmount] = useState(chargedTotal.toFixed(2));
    const [date, setDate] = useState(DateTime.fromSeconds(Math.min(...charges.map(charge => charge.date)), { zone: "utc" }).toISODate() ?? "");
    const [friendIds, setFriendIds] = useState<number[]>([]);
    const [splitMethod, setSplitMethod] = useState<"equal" | "custom">("equal");
    const [owedShares, setOwedShares] = useState<Record<number, string>>({});
    const fieldId = useId();
    const { data: friends = [], isPending: friendsPending, isError: friendsError } = useSplitwiseFriends(true);
    const { data: currentUser } = useSplitwiseCurrentUser(true);
    const createExpense = useCreateSplitwiseExpense();

    const amountCents = parseMoneyToCents(amount);
    const ways = friendIds.length + 1;
    // Mirrors the server's equal split: shares round half up to the cent and the last friend absorbs the remainder,
    // so you (listed first) pay the rounded share and your friends owe the rest
    const equalShareCents = amountCents === null ? 0 : Math.round(amountCents / ways);
    const participantIds = currentUser ? [currentUser.id, ...friendIds] : [];
    const customCents = participantIds.map(userId => parseMoneyToCents(owedShares[userId] ?? ""));
    const remainingCents = (amountCents ?? 0) - customCents.reduce<number>((sum, cents) => sum + (cents ?? 0), 0);
    const yourShareCents = splitMethod === "equal" ? equalShareCents : customCents[0] ?? 0;
    const splitIsValid = splitMethod === "equal" || (participantIds.length > 0 && customCents.every(cents => cents !== null) && remainingCents === 0);
    const canCreate = !!description.trim() && !!amountCents && friendIds.length > 0 && !!currentUser && splitIsValid && !createExpense.isPending;

    const shareInput = (userId: number, label: string) => (
        <div key={userId} className="flex items-center gap-3">
            <Label htmlFor={`${fieldId}-share-${userId}`} className="flex-1 text-sm font-normal text-foreground">{label}</Label>
            <Input
                id={`${fieldId}-share-${userId}`}
                inputMode="decimal"
                placeholder="0.00"
                className="h-10 w-28 text-right text-base tabular-nums"
                value={owedShares[userId] ?? ""}
                onChange={event => setOwedShares(shares => ({ ...shares, [userId]: event.target.value }))}
            />
        </div>
    );

    const owedCents = (amountCents ?? 0) - yourShareCents;
    const alreadyPaid = friends.filter(friend => friendIds.includes(friend.id)).flatMap(friend => {
        const payback = paybacks.find(other => other.amount < 0 && other.responsible_party?.toLowerCase().includes(friendName(friend).toLowerCase()));
        return payback ? [{ friend: friendName(friend), payback }] : [];
    });

    const create = async (andFile: boolean) => {
        try {
            const expense = await createExpense.mutateAsync({
                description: description.trim(),
                amount: Number(amount),
                friend_ids: friendIds,
                split_method: splitMethod,
                owed_shares: splitMethod === "custom"
                    ? Object.fromEntries(participantIds.map(userId => [String(userId), Number(owedShares[userId])]))
                    : null,
                date: date || null,
                currency_code: "USD",
            });
            onCreated(expense.line_item_id, andFile);
        } catch (error) {
            showErrorToast(error);
        }
    };

    return (
        <div className="space-y-4 rounded-lg border p-4">
            <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-description`} className="text-sm text-muted-foreground">Splitwise description</Label>
                <Input id={`${fieldId}-description`} value={description} onChange={event => setDescription(event.target.value)} className="h-10 text-base" />
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label htmlFor={`${fieldId}-amount`} className="text-sm text-muted-foreground">Amount</Label>
                    <Input id={`${fieldId}-amount`} inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} className="h-10 text-base tabular-nums" />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor={`${fieldId}-date`} className="text-sm text-muted-foreground">Date</Label>
                    <Input id={`${fieldId}-date`} type="date" value={date} onChange={event => setDate(event.target.value)} className="h-10 text-base" />
                </div>
            </div>
            <fieldset>
                <legend className="mb-2 text-sm text-muted-foreground">Split with</legend>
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
                                    {friendName(friend)}
                                </button>
                            );
                        })}
                    </div>
                )}
            </fieldset>
            <div role="radiogroup" aria-label="How to split" className="inline-flex rounded-md border p-0.5">
                {(["equal", "custom"] as const).map(method => (
                    <button
                        key={method}
                        type="button"
                        role="radio"
                        aria-checked={splitMethod === method}
                        onClick={() => setSplitMethod(method)}
                        className={cn("rounded px-3 py-1 text-sm", splitMethod === method ? "bg-foreground text-white" : "text-foreground")}
                    >
                        {method === "equal" ? "Equally" : "Custom amounts"}
                    </button>
                ))}
            </div>
            {splitMethod === "custom" && friendIds.length > 0 && currentUser && (
                <div className="space-y-2">
                    {shareInput(currentUser.id, "Your share")}
                    {friends.filter(friend => friendIds.includes(friend.id)).map(friend => shareInput(friend.id, friendName(friend)))}
                    <p className={cn("text-right text-sm tabular-nums", remainingCents === 0 ? "text-muted-foreground" : "text-amber-700")}>
                        {remainingCents === 0 ? "Adds up to the amount" : `${CurrencyFormatter.format(Math.abs(remainingCents) / 100)} ${remainingCents > 0 ? "left to assign" : "too much"}`}
                    </p>
                </div>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
                {friendIds.length === 0 || amountCents === null
                    ? "Choose who you split it with."
                    : splitMethod === "equal"
                        ? <>Split {ways} ways: <span className="font-medium text-foreground">{CurrencyFormatter.format(equalShareCents / 100)}</span> each, so they owe you <span className="font-medium text-foreground">{CurrencyFormatter.format((amountCents - equalShareCents) / 100)}</span>.</>
                        : splitIsValid && <>You pay <span className="font-medium text-foreground">{CurrencyFormatter.format(yourShareCents / 100)}</span>, so they owe you <span className="font-medium text-foreground">{CurrencyFormatter.format((amountCents - yourShareCents) / 100)}</span>.</>}
            </p>
            {alreadyPaid.map(({ friend, payback }) => (
                <p key={payback.id} role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {friend} already paid you back {CurrencyFormatter.format(-payback.amount)} on {payback.payment_method}. Link that payment instead of splitting with {friend} again.
                </p>
            ))}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
                {fileTotal !== undefined && (
                    <Button type="button" variant="outline" size="sm" onClick={() => void create(false)} disabled={!canCreate}>Only add to Splitwise</Button>
                )}
                <Button type="button" size="sm" onClick={() => void create(fileTotal !== undefined)} disabled={!canCreate}>
                    {createExpense.isPending ? <Spinner size="sm" /> : fileTotal !== undefined
                        ? <>Add to Splitwise & file · {CurrencyFormatter.format(fileTotal - owedCents / 100)}</>
                        : "Add to Splitwise"}
                </Button>
            </div>
        </div>
    );
}

/**
 * Everything that makes an expense cost less than the charge: paybacks we spotted, transactions linked by hand, and
 * a Splitwise expense created on the spot. Linked transactions are filed together as one expense.
 */
export function SplitAndLink({ lineItem, lineItems, name, linkedIds, excluded = [], setExcluded, onLink, onUnlink, fileTotal, onSplit, onSplitOpenChange }: SplitAndLinkProps) {
    const [panel, setPanelState] = useState<"splitwise" | "link" | null>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const setPanel = (next: "splitwise" | "link" | null) => {
        setPanelState(next);
        onSplitOpenChange?.(next === "splitwise");
    };
    const linked = lineItems.filter(other => linkedIds.includes(other.id));
    const charges = [lineItem, ...linked].filter(item => item.amount > 0 && !excluded.includes(item.id));
    useEffect(() => {
        if (panel) panelRef.current?.scrollIntoView({ block: "start" });
    }, [panel]);
    const suggestions = useMemo(
        () => findRelated(lineItem, lineItems).filter(related => !linkedIds.includes(related.lineItem.id)),
        [lineItem, lineItems, linkedIds]
    );

    return (
        <section aria-label="Split and link" className="space-y-3">
            <p className="text-sm text-muted-foreground">Split & link</p>
            <div className="grid grid-cols-2 gap-2">
                {lineItem.amount > 0 && charges.length > 0 && (
                    <Button type="button" variant="outline" size="sm" className="h-11 px-2" aria-expanded={panel === "splitwise"} onClick={() => setPanel(panel === "splitwise" ? null : "splitwise")}>
                        <Users className="h-4 w-4" /> Split on Splitwise
                    </Button>
                )}
                <Button type="button" variant="outline" size="sm" className="h-11 px-2" aria-expanded={panel === "link"} onClick={() => setPanel(panel === "link" ? null : "link")}>
                    <Link2 className="h-4 w-4" /> Link a transaction
                </Button>
            </div>

            {panel && <div ref={panelRef} className="scroll-mt-14">
                {panel === "splitwise" && (
                    <SplitwisePanel
                        charges={charges}
                        paybacks={[...linked.filter(item => !excluded.includes(item.id)), ...suggestions.map(suggestion => suggestion.lineItem)]}
                        name={name}
                        fileTotal={onSplit ? fileTotal : undefined}
                        onClose={() => setPanel(null)}
                        onCreated={(lineItemId, andFile) => {
                            setPanel(null);
                            if (!lineItemId) {
                                showSuccessToast("It will appear after the next sync, ready to link", "Added to Splitwise");
                                return;
                            }
                            // Linked even when filing along with it, so a failed file leaves it in place to retry
                            onLink(lineItemId);
                            onSplit?.(lineItemId, andFile);
                            if (!andFile) showSuccessToast("Linked to this expense, so it counts only your share", "Added to Splitwise");
                        }}
                    />
                )}
                {panel === "link" && <LinkPicker lineItem={lineItem} lineItems={lineItems} linkedIds={linkedIds} onLink={onLink} onClose={() => setPanel(null)} />}
            </div>}

            {linked.length > 0 && panel !== "splitwise" && (
                <ul aria-label="Linked transactions" className="divide-y rounded-lg border bg-[#F8FAFC]">
                    <TransactionRow lineItem={lineItem} action={null}>
                        {setExcluded && <ExcludeFromTotal item={lineItem} excluded={excluded} setExcluded={setExcluded} />}
                    </TransactionRow>
                    {linked.map(other => (
                        <TransactionRow
                            key={other.id}
                            lineItem={other}
                            action={(
                                <button type="button" aria-label={`Unlink ${transactionText(other).title}`} onClick={() => onUnlink(other.id)} className="rounded-full p-1 text-muted-foreground hover:bg-gray-200 hover:text-foreground">
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                        >
                            {setExcluded && <ExcludeFromTotal item={other} excluded={excluded} setExcluded={setExcluded} />}
                        </TransactionRow>
                    ))}
                </ul>
            )}
            {suggestions.length > 0 && panel !== "link" && (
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
