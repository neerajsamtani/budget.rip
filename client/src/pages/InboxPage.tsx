import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { CheckCircle2, ChevronLeft } from "lucide-react";
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SplitAndLink } from "../components/inbox/SplitAndLink";
import { Money } from "../components/Money";
import { SyncButton } from "../components/SyncButton";
import { LineItemInterface, useLineItems, useLineItemsDispatch } from "../contexts/LineItemsContext";
import {
    useAcceptEventSuggestion, useCategories, useCreateEvent, useCreateEventHint, useDeleteEvent, useMonthlyBreakdown
} from "../hooks/useApi";
import { DateFormatter } from "../utils/formatters";
import defaultNameCleanup, { formatSuggestionSource, transactionText } from "../utils/stringHelpers";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

const DayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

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
        <div>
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
                                            "flex min-h-14 w-full items-center gap-3 border-l-2 px-4 py-2.5 text-left transition-colors active:bg-gray-100",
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
    // Phones show position and Skip in the sheet's top bar instead of the footer
    footerExtras?: React.ReactNode;
    mobile?: boolean;
    onDone: (filedIds: string[]) => void;
}

function FileForm({ lineItem, lineItems, footerExtras, mobile = false, onDone }: FileFormProps) {
    const suggestion = lineItem.event_suggestion;
    const { title, detail } = transactionText(lineItem);
    const [name, setName] = useState(suggestion?.name ?? defaultNameCleanup(title));
    const [categoryId, setCategoryId] = useState(suggestion?.category_id ?? "");
    const [linkedIds, setLinkedIds] = useState<string[]>([]);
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

    // A transaction linked straight after creating it in Splitwise is not in the list until the refetch lands
    const linked = lineItems.filter(other => linkedIds.includes(other.id));
    const netAmount = linked.reduce((sum, other) => sum + other.amount, lineItem.amount);
    const category = categories.find(option => option.id === categoryId);

    // The suggested category first, then the ones you spend the most in, so most transactions need one tap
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
        const lineItemIds = [lineItem.id, ...linked.map(other => other.id)];
        try {
            const event = suggestion && lineItemIds.length === 1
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

    const fileButton = (
        <Button type="submit" disabled={!category || !name.trim() || isPending} className={mobile ? "h-12 w-full text-base" : "min-w-44"}>
            {isPending ? <Spinner size="sm" /> : <>File · <Money amount={netAmount} /></>}
        </Button>
    );

    return (
        <form
            className="flex h-full min-h-0 flex-col"
            onSubmit={event => {
                event.preventDefault();
                void file();
            }}
        >
            <div className={cn("min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain", mobile ? "px-4 py-5" : "px-8 py-6")}>
                {mobile ? (
                    <div className="flex flex-col items-center gap-1 text-center">
                        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
                        <Money amount={lineItem.amount} className="text-4xl font-semibold tracking-tight text-foreground" />
                        <p className="text-sm text-muted-foreground">
                            {DateFormatter.format(lineItem.date * 1000)} · {lineItem.payment_method}
                            {detail && <span className="block truncate">{detail}</span>}
                        </p>
                    </div>
                ) : (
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
                )}

                <div className="space-y-2">
                    <Label htmlFor="inbox-name" className="text-sm text-muted-foreground">Name</Label>
                    <Input id="inbox-name" value={name} onChange={event => setName(event.target.value)} className="h-11 text-base" />
                </div>

                <fieldset className="space-y-2">
                    <legend className="mb-2 text-sm text-muted-foreground">Category</legend>
                    {/* One swipeable row on phones keeps the form short; wider screens wrap */}
                    <div className={cn("flex gap-2", mobile ? "-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" : "flex-wrap")}>
                        {quickCategories.map(option => (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={option.id === categoryId}
                                onClick={() => setCategoryId(option.id)}
                                className={cn(
                                    "flex shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                                    mobile ? "h-10" : "py-1.5",
                                    option.id === categoryId ? "border-foreground bg-foreground text-white" : "bg-white text-foreground hover:border-gray-400"
                                )}
                            >
                                <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(option.name) }} />
                                {option.name}
                            </button>
                        ))}
                        <Select value={otherCategories.some(option => option.id === categoryId) ? categoryId : ""} onValueChange={setCategoryId}>
                            <SelectTrigger aria-label="Other categories" className={cn("w-auto shrink-0 rounded-full px-3.5 text-sm", mobile ? "data-[size=default]:h-10" : "data-[size=default]:h-[34px]")}>
                                <SelectValue placeholder="More…" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                {otherCategories.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    {suggestion && <p className="text-xs text-muted-foreground">Suggested by {formatSuggestionSource(suggestion)}</p>}
                </fieldset>

                <SplitAndLink
                    lineItem={lineItem}
                    lineItems={lineItems}
                    name={name.trim()}
                    linkedIds={linkedIds}
                    onLink={id => setLinkedIds(ids => [...ids, id])}
                    onUnlink={id => setLinkedIds(ids => ids.filter(linkedId => linkedId !== id))}
                />

                {canMakeRule && (
                    <label className="flex cursor-pointer items-center gap-3 text-sm text-foreground">
                        <Checkbox checked={makeRule} onCheckedChange={checked => setMakeRule(checked === true)} />
                        Always file {merchant} as {name.trim() && name.trim() !== merchant ? `“${name.trim()}” in ` : ""}{category?.name ?? "this"}
                    </label>
                )}
            </div>

            <div className={cn("flex items-center gap-3 border-t bg-white", mobile ? "safe-area-bottom px-4 pt-3" : "px-8 py-3")}>
                {footerExtras}
                {fileButton}
            </div>
        </form>
    );
}

function AllCaughtUp() {
    return (
        <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            <h1 className="text-2xl font-semibold text-foreground">You're all caught up</h1>
            <p className="text-muted-foreground">Everything is filed. Your spending totals are complete.</p>
            <Link to="/" className="text-primary">See spending →</Link>
        </div>
    );
}

export default function InboxPage() {
    const { lineItems, isPending } = useLineItems();
    const isDesktop = useMediaQuery("(min-width: 64rem)");
    const [selectedId, setSelectedId] = useState<string>();
    // Phones open one transaction at a time over the list
    const [sheetOpen, setSheetOpen] = useState(false);

    const index = Math.max(0, lineItems.findIndex(lineItem => lineItem.id === selectedId));
    const current = lineItems[index];
    // Move to the next item still in the inbox, wrapping to the top after the last one
    const goToNext = (leaving: string[]) => {
        const remaining = [...lineItems.slice(index + 1), ...lineItems.slice(0, index)];
        const next = remaining.find(lineItem => !leaving.includes(lineItem.id));
        setSelectedId(next?.id);
        if (!next) setSheetOpen(false);
    };

    if (isPending && lineItems.length === 0) {
        return <div className="flex justify-center py-20"><Spinner size="md" /></div>;
    }
    if (!current) return <AllCaughtUp />;

    const position = `${index + 1} of ${lineItems.length}`;
    const header = (
        <div className="flex items-center gap-2 px-4 pb-1 pt-5">
            <h1 className="text-xl font-semibold text-foreground">Inbox</h1>
            <span className="mr-auto text-sm text-muted-foreground">{lineItems.length} to file</span>
            {!isDesktop && <SyncButton compact />}
        </div>
    );
    const list = (
        <InboxList
            lineItems={lineItems}
            selectedId={isDesktop ? current.id : undefined}
            onSelect={id => {
                setSelectedId(id);
                setSheetOpen(true);
            }}
        />
    );

    if (isDesktop) {
        return (
            <div className="flex h-screen">
                <div className="w-[22rem] shrink-0 overflow-y-auto border-r">
                    {header}
                    {list}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="mx-auto h-full max-w-2xl">
                        <FileForm
                            key={current.id}
                            lineItem={current}
                            lineItems={lineItems}
                            onDone={goToNext}
                            footerExtras={(
                                <>
                                    <span className="text-sm text-muted-foreground tabular-nums">{position}</span>
                                    <Button type="button" variant="ghost" className="ml-auto" onClick={() => goToNext([])}>Skip</Button>
                                </>
                            )}
                        />
                    </div>
                </div>
            </div>
        );
    }

    return (
        <>
            {header}
            {list}
            {sheetOpen && (
                <div role="dialog" aria-modal="true" aria-label={transactionText(current).title} className="fixed inset-0 z-40 flex flex-col bg-white">
                    <div className="flex h-12 shrink-0 items-center border-b px-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setSheetOpen(false)}>
                            <ChevronLeft className="h-5 w-5" /> Inbox
                        </Button>
                        <span className="flex-1 text-center text-sm text-muted-foreground tabular-nums">{position}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => goToNext([])}>Skip</Button>
                    </div>
                    <div className="min-h-0 flex-1">
                        <FileForm key={current.id} lineItem={current} lineItems={lineItems} onDone={goToNext} mobile />
                    </div>
                </div>
            )}
        </>
    );
}
