import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { CheckCircle2, ChevronLeft, List } from "lucide-react";
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Money } from "../components/Money";
import { LineItemInterface, useLineItems, useLineItemsDispatch } from "../contexts/LineItemsContext";
import {
    useAcceptEventSuggestion, useCategories, useCreateEvent, useCreateEventHint, useDeleteEvent, useMonthlyBreakdown
} from "../hooks/useApi";
import { DateFormatter } from "../utils/formatters";
import defaultNameCleanup, { formatSuggestionSource, transactionText } from "../utils/stringHelpers";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

const DAY_SECONDS = 24 * 60 * 60;
const DayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

interface Related {
    lineItem: LineItemInterface;
    reason: string;
}

// Money moving the other way within a few days, for about half or all of this amount, is usually a friend paying back
// their share or a transfer between your own accounts. Grouping them makes the expense show its true cost.
function findRelated(lineItem: LineItemInterface, lineItems: LineItemInterface[]): Related[] {
    const near = (value: number, target: number) => Math.abs(value - target) <= target * 0.02;
    return lineItems.flatMap(other => {
        if (other.id === lineItem.id || Math.sign(other.amount) === Math.sign(lineItem.amount)) return [];
        if (Math.abs(other.date - lineItem.date) > 3 * DAY_SECONDS) return [];
        const ratio = Math.abs(other.amount) / Math.abs(lineItem.amount);
        const who = other.source === "stripe_api" ? transactionText(other).title : other.responsible_party || transactionText(other).title;
        const share = near(ratio, 0.5) ? "half of this" : near(ratio, 1) ? "all of this" : near(ratio, 2) ? "twice this" : "";
        if (!share) return [];
        const reason = other.amount < 0 ? `${who} paid you back ${share}` : `Your ${who} charge, ${share}`;
        return [{ lineItem: other, reason }];
    });
}

function Avatar({ name }: { name: string }) {
    const initial = name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "·";
    return (
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF1F6] text-sm font-semibold text-[#3D5A96]">
            {initial}
        </span>
    );
}

function sourceLine(lineItem: LineItemInterface) {
    return lineItem.source === "stripe_api" ? lineItem.payment_method : `${lineItem.payment_method} · ${lineItem.responsible_party}`;
}

function InboxList({ lineItems, selectedId, onSelect }: { lineItems: LineItemInterface[]; selectedId?: string; onSelect: (id: string) => void }) {
    const categoryColor = useCategoryColor();
    const days = useMemo(() => {
        const groups = new Map<string, LineItemInterface[]>();
        lineItems.forEach(lineItem => {
            const day = DayFormatter.format(lineItem.date * 1000);
            groups.set(day, [...(groups.get(day) ?? []), lineItem]);
        });
        return [...groups];
    }, [lineItems]);

    return (
        <div className="divide-y divide-transparent">
            {days.map(([day, items]) => (
                <section key={day} aria-label={day}>
                    <h2 className="sticky top-0 z-10 bg-white/95 px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">{day}</h2>
                    <ul>
                        {items.map(lineItem => {
                            const { title } = transactionText(lineItem);
                            const suggested = lineItem.event_suggestion?.category;
                            const selected = lineItem.id === selectedId;
                            return (
                                <li key={lineItem.id}>
                                    <button
                                        type="button"
                                        onClick={() => onSelect(lineItem.id)}
                                        aria-current={selected || undefined}
                                        className={cn(
                                            "flex w-full items-center gap-3 border-l-2 px-4 py-2.5 text-left transition-colors",
                                            selected ? "border-primary bg-primary-light/70" : "border-transparent hover:bg-gray-50"
                                        )}
                                    >
                                        <Avatar name={title} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-medium text-foreground">{title}</span>
                                            <span className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                                                {suggested ? (
                                                    <>
                                                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(suggested) }} />
                                                        {suggested}?
                                                    </>
                                                ) : sourceLine(lineItem)}
                                            </span>
                                        </span>
                                        <Money amount={lineItem.amount} className="font-medium text-foreground" />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </div>
    );
}

interface FileFormProps {
    lineItem: LineItemInterface;
    lineItems: LineItemInterface[];
    position: string;
    onDone: (filedIds: string[]) => void;
    onSkip: () => void;
}

function FileForm({ lineItem, lineItems, position, onDone, onSkip }: FileFormProps) {
    const suggestion = lineItem.event_suggestion;
    const { title, detail } = transactionText(lineItem);
    const [name, setName] = useState(suggestion?.name ?? defaultNameCleanup(title));
    const [categoryId, setCategoryId] = useState(suggestion?.category_id ?? "");
    const [relatedIds, setRelatedIds] = useState<string[]>([]);
    const [makeRule, setMakeRule] = useState(false);
    const { data: categories = [] } = useCategories();
    const { data: breakdown } = useMonthlyBreakdown();
    const categoryColor = useCategoryColor();
    const createEvent = useCreateEvent();
    const acceptSuggestion = useAcceptEventSuggestion();
    const createHint = useCreateEventHint();
    const deleteEvent = useDeleteEvent();
    const lineItemsDispatch = useLineItemsDispatch();
    const { refetch } = useLineItems();

    const related = useMemo(() => findRelated(lineItem, lineItems), [lineItem, lineItems]);
    const netAmount = lineItem.amount + related.filter(r => relatedIds.includes(r.lineItem.id)).reduce((sum, r) => sum + r.lineItem.amount, 0);
    const category = categories.find(option => option.id === categoryId);

    // The suggested category first, then the ones you spend the most in, so most transactions need one click
    const quickCategories = useMemo(() => {
        const spent = (categoryName: string) => (breakdown?.[categoryName] ?? []).reduce((sum, month) => sum + month.amount, 0);
        const ranked = [...categories].sort((a, b) => spent(b.name) - spent(a.name));
        const suggested = ranked.find(option => option.id === suggestion?.category_id);
        return [...(suggested ? [suggested] : []), ...ranked.filter(option => option !== suggested)].slice(0, 5);
    }, [categories, breakdown, suggestion?.category_id]);
    const otherCategories = categories.filter(option => !quickCategories.includes(option));

    const merchant = lineItem.source === "stripe_api" ? lineItem.responsible_party : "";
    const canMakeRule = !!merchant && suggestion?.source !== "event_hint";
    const isPending = createEvent.isPending || acceptSuggestion.isPending;

    const file = async () => {
        if (!category) return;
        const lineItemIds = [lineItem.id, ...relatedIds];
        try {
            const event = suggestion && relatedIds.length === 0
                ? await acceptSuggestion.mutateAsync({ suggestionId: suggestion.id, name: name.trim(), categoryId: category.id })
                : await createEvent.mutateAsync({ name: name.trim(), category: category.name, line_items: lineItemIds, is_duplicate_transaction: false, tags: [] }) as { id: string };
            if (makeRule) {
                await createHint.mutateAsync({
                    name: merchant,
                    cel_expression: `responsible_party == ${JSON.stringify(merchant)}`,
                    prefill_name: name.trim(),
                    prefill_category_id: category.id,
                });
            }
            onDone(lineItemIds);
            lineItemsDispatch({ type: "remove_line_items", lineItemIds });
            showSuccessToast(`${name.trim()} · ${category.name}${makeRule ? " · rule saved" : ""}`, "Filed", {
                label: "Undo",
                onClick: () => deleteEvent.mutateAsync(event.id).then(() => refetch?.(), showErrorToast),
            });
        } catch (error) {
            showErrorToast(error);
        }
    };

    return (
        <form
            className="flex h-full flex-col"
            onSubmit={event => {
                event.preventDefault();
                void file();
            }}
        >
            <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6 md:px-8">
                <div className="flex items-start gap-4">
                    <Avatar name={title} />
                    <div className="min-w-0 flex-1">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {DateFormatter.format(lineItem.date * 1000)} · {lineItem.payment_method}{detail ? ` · ${detail}` : ""}
                        </p>
                    </div>
                    <Money amount={lineItem.amount} className="text-2xl font-semibold text-foreground" />
                </div>

                <div className="space-y-2">
                    <Label htmlFor="inbox-name" className="text-sm text-muted-foreground">Name</Label>
                    <Input id="inbox-name" value={name} onChange={event => setName(event.target.value)} className="h-11 text-base" />
                </div>

                <fieldset className="space-y-2">
                    <legend className="mb-2 text-sm text-muted-foreground">Category</legend>
                    <div className="flex flex-wrap gap-2">
                        {quickCategories.map(option => (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={option.id === categoryId}
                                onClick={() => setCategoryId(option.id)}
                                className={cn(
                                    "flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                                    option.id === categoryId ? "border-foreground bg-foreground text-white" : "bg-white text-foreground hover:border-gray-400"
                                )}
                            >
                                <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(option.name) }} />
                                {option.name}
                            </button>
                        ))}
                        <Select value={otherCategories.some(option => option.id === categoryId) ? categoryId : ""} onValueChange={setCategoryId}>
                            <SelectTrigger aria-label="Other categories" className="w-auto rounded-full px-3.5 text-sm data-[size=default]:h-[34px]">
                                <SelectValue placeholder="More…" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                {otherCategories.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    {suggestion && <p className="text-xs text-muted-foreground">Suggested by {formatSuggestionSource(suggestion)}</p>}
                </fieldset>

                {related.length > 0 && (
                    <fieldset>
                        <legend className="mb-2 text-sm text-muted-foreground">Looks related</legend>
                        <ul className="divide-y rounded-lg border">
                            {related.map(({ lineItem: other, reason }) => (
                                <li key={other.id}>
                                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                                        <Checkbox
                                            checked={relatedIds.includes(other.id)}
                                            onCheckedChange={checked => setRelatedIds(ids => checked ? [...ids, other.id] : ids.filter(id => id !== other.id))}
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-medium text-foreground">{reason}</span>
                                            <span className="block truncate text-xs text-muted-foreground">
                                                {transactionText(other).title} · {other.payment_method} · {DateFormatter.format(other.date * 1000)}
                                            </span>
                                        </span>
                                        <Money amount={other.amount} className="text-sm" />
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </fieldset>
                )}

                {canMakeRule && (
                    <label className="flex cursor-pointer items-center gap-3 text-sm text-foreground">
                        <Checkbox checked={makeRule} onCheckedChange={checked => setMakeRule(checked === true)} />
                        Always file {merchant} as {name.trim() && name.trim() !== merchant ? `“${name.trim()}” in ` : ""}{category?.name ?? "this"}
                    </label>
                )}
            </div>

            <div className="flex items-center gap-3 border-t bg-white px-5 py-3 md:px-8">
                <span className="text-sm text-muted-foreground tabular-nums">{position}</span>
                <Button type="button" variant="ghost" className="ml-auto" onClick={onSkip}>Skip</Button>
                <Button type="submit" disabled={!category || !name.trim() || isPending} className="min-w-44">
                    {isPending ? <Spinner size="sm" /> : <>File · <Money amount={netAmount} /></>}
                </Button>
            </div>
        </form>
    );
}

export default function InboxPage() {
    const { lineItems, isPending } = useLineItems();
    const isDesktop = useMediaQuery("(min-width: 64rem)");
    const [selectedId, setSelectedId] = useState<string>();
    const [showList, setShowList] = useState(false);

    const index = Math.max(0, lineItems.findIndex(lineItem => lineItem.id === selectedId));
    const current = lineItems[index];
    // Move to the next item still in the inbox, wrapping to the top after the last one
    const goToNext = (leaving: string[]) => {
        const remaining = [...lineItems.slice(index + 1), ...lineItems.slice(0, index)];
        setSelectedId(remaining.find(lineItem => !leaving.includes(lineItem.id))?.id);
    };

    if (isPending && lineItems.length === 0) {
        return <div className="flex justify-center py-20"><Spinner size="md" /></div>;
    }

    if (!current) {
        return (
            <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                <h1 className="text-2xl font-semibold text-foreground">You're all caught up</h1>
                <p className="text-muted-foreground">Everything is filed. Your spending totals are complete.</p>
                <Link to="/" className="text-primary">See spending →</Link>
            </div>
        );
    }

    const position = `${index + 1} of ${lineItems.length}`;
    const form = (
        <FileForm
            key={current.id}
            lineItem={current}
            lineItems={lineItems}
            position={position}
            onDone={goToNext}
            onSkip={() => goToNext([])}
        />
    );
    const list = (
        <InboxList
            lineItems={lineItems}
            selectedId={current.id}
            onSelect={id => {
                setSelectedId(id);
                setShowList(false);
            }}
        />
    );

    if (isDesktop) {
        return (
            <div className="flex h-screen">
                <div className="w-[22rem] shrink-0 overflow-y-auto border-r">
                    <div className="flex items-baseline justify-between px-4 pt-6">
                        <h1 className="text-xl font-semibold text-foreground">Inbox</h1>
                        <span className="text-sm text-muted-foreground">{lineItems.length} to file</span>
                    </div>
                    {list}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="mx-auto h-full max-w-2xl">{form}</div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-[calc(100dvh-7.5rem)] flex-col">
            <div className="flex items-center justify-between border-b px-4 py-2">
                {showList ? (
                    <button type="button" className="flex items-center gap-1 text-sm text-primary" onClick={() => setShowList(false)}>
                        <ChevronLeft className="h-4 w-4" /> Back
                    </button>
                ) : (
                    <h1 className="text-base font-semibold text-foreground">Inbox</h1>
                )}
                {!showList && (
                    <button type="button" className="flex items-center gap-1.5 text-sm text-primary" onClick={() => setShowList(true)}>
                        <List className="h-4 w-4" /> All {lineItems.length}
                    </button>
                )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{showList ? list : form}</div>
        </div>
    );
}
