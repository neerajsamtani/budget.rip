import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { Banknote, CheckCircle2, ChevronLeft, CreditCard, LucideIcon, Plus, Search, Send, SlidersHorizontal, Users } from "lucide-react";
import { DateTime } from "luxon";
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import CreateManualTransactionModal from "../components/CreateManualTransactionModal";
import { SplitAndLink } from "../components/inbox/SplitAndLink";
import PaymentMethodFilter from "../components/PaymentMethodFilter";
import { Money } from "../components/Money";
import { SyncButton } from "../components/SyncButton";
import { LineItemInterface, useLineItems, useLineItemsDispatch } from "../contexts/LineItemsContext";
import {
    useAcceptEventSuggestion, useCategories, useCreateEvent, useCreateEventHint, useDeleteEvent, useEvaluateEventHints, useEvents, useTags
} from "../hooks/useApi";
import { Tag, TagsField } from "../components/TagsField";
import { calculateEventTotal } from "../utils/eventHelpers";
import { DateFormatter } from "../utils/formatters";
import defaultNameCleanup, { formatSuggestionSource, transactionText } from "../utils/stringHelpers";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

const DayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// Where the money moved says more at a glance than the merchant's initial would
const SOURCE_ICONS: Record<string, LucideIcon> = { stripe_api: CreditCard, venmo_api: Send, splitwise_api: Users, manual: Banknote };

function SourceIcon({ source }: { source?: string }) {
    const Icon = SOURCE_ICONS[source ?? ""] ?? Banknote;
    return (
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF1F6] text-[#3D5A96]">
            <Icon className="h-4 w-4" />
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
                                        <SourceIcon source={lineItem.source} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-medium text-foreground">{title}</span>
                                            <span className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                                                {suggested && (
                                                    <>
                                                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(suggested) }} />
                                                        {suggested}? ·
                                                    </>
                                                )}
                                                <span className="truncate">{sourceLine(lineItem)}</span>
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
    // Skip (and on wide screens the position) sit beside File, within thumb reach on phones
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
    const [tags, setTags] = useState<Tag[]>([]);
    const [dateOverride, setDateOverride] = useState("");
    const [isDuplicate, setIsDuplicate] = useState(false);
    const [splitOpen, setSplitOpen] = useState(false);
    const [splitIds, setSplitIds] = useState<string[]>([]);
    const { data: existingTags = [], isLoading: tagsLoading } = useTags();
    const { data: categories = [] } = useCategories();
    // Filed in the last 90 days, to put the categories you use most often first (day-rounded so the query is shared)
    const [recentStart, recentEnd] = useMemo(() => {
        const today = DateTime.utc().startOf("day");
        return [today.minus({ days: 90 }).toUnixInteger(), today.endOf("day").toUnixInteger()];
    }, []);
    const { data: recentEvents = [] } = useEvents(recentStart, recentEnd);
    const categoryColor = useCategoryColor();
    const createEvent = useCreateEvent();
    const acceptSuggestion = useAcceptEventSuggestion();
    const createHint = useCreateEventHint();
    const deleteEvent = useDeleteEvent();
    const lineItemsDispatch = useLineItemsDispatch();
    const { refetch } = useLineItems();

    // A transaction linked straight after creating it in Splitwise is not in the list until the refetch lands
    const linked = lineItems.filter(other => linkedIds.includes(other.id));
    const netAmount = calculateEventTotal([lineItem, ...linked], isDuplicate && linked.length > 0);
    const category = categories.find(option => option.id === categoryId);
    // Hints can match a group as a whole (say, transfers that sum to zero), so ask again once anything is linked
    const groupIds = [lineItem.id, ...linked.map(other => other.id)];
    const { data: groupSuggestion } = useEvaluateEventHints(groupIds, linked.length > 0);
    const groupCategoryId = categories.find(option => option.name === groupSuggestion?.category)?.id;
    const showGroupSuggestion = !!groupSuggestion && linked.length > 0 && (groupSuggestion.name !== name || (!!groupCategoryId && groupCategoryId !== categoryId));

    // The suggested category first, then the ones you spend the most in, so most transactions need one tap
    const quickCategories = useMemo(() => {
        const uses = (categoryName: string) => recentEvents.filter(event => event.category === categoryName).length;
        const ranked = [...categories].sort((a, b) => uses(b.name) - uses(a.name));
        const suggested = ranked.find(option => option.id === suggestion?.category_id);
        return [...(suggested ? [suggested] : []), ...ranked.filter(option => option !== suggested)].slice(0, 5);
    }, [categories, recentEvents, suggestion?.category_id]);
    const otherCategories = categories.filter(option => !quickCategories.includes(option));
    const otherSelected = otherCategories.some(option => option.id === categoryId);

    const merchant = lineItem.source === "stripe_api" ? lineItem.responsible_party : "";
    const canMakeRule = !!merchant && suggestion?.source !== "event_hint";
    const isPending = createEvent.isPending || acceptSuggestion.isPending;

    const file = async (splitId?: string) => {
        if (!category) return;
        // A Splitwise expense created and filed in one step isn't in the list yet, so its id is passed in
        const lineItemIds = [...new Set([...groupIds, ...(splitId ? [splitId] : [])])];
        // Undo would delete only the expense here, leaving friends charged in Splitwise
        const includesSplit = !!splitId || lineItemIds.some(id => splitIds.includes(id));
        // Accepting a suggestion can't carry tags or the other options, so those file as a new event instead
        const usesOptions = tags.length > 0 || !!dateOverride || (isDuplicate && linked.length > 0);
        try {
            const event = suggestion && lineItemIds.length === 1 && !usesOptions
                ? await acceptSuggestion.mutateAsync({ suggestionId: suggestion.id, name: name.trim(), categoryId: category.id })
                : await createEvent.mutateAsync({
                    name: name.trim(),
                    category: category.name,
                    line_items: lineItemIds,
                    date: dateOverride || undefined,
                    is_duplicate_transaction: isDuplicate && linked.length > 0,
                    tags: tags.map(tag => tag.text),
                }) as { id: string };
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
            showSuccessToast(`${name.trim()} · ${category.name}${makeRule ? " · rule saved" : ""}`, "Filed", includesSplit ? undefined : {
                label: "Undo",
                onClick: () => deleteEvent.mutateAsync(event.id).then(() => refetch?.(), showErrorToast),
            });
        } catch (error) {
            showErrorToast(error, splitId ? "Added to Splitwise and linked, but not filed" : "Error");
        }
    };

    // Notes, and editing or deleting a manual transaction, live on the transaction's own page
    const detailsLink = (
        <Link to={`/line_items/${lineItem.id}?returnTo=${encodeURIComponent("/inbox")}`} className="text-sm text-primary">
            Transaction details
        </Link>
    );

    const canFile = !!category && !!name.trim() && !isPending;
    // While a split is being set up, its own button files with it, so File would only file the full amount by mistake.
    // Money's green for money in is unreadable on the primary button, so the amount takes the button's text color.
    const fileButton = splitOpen ? (
        <span className={cn("text-sm text-muted-foreground", mobile ? "flex-1 text-center" : "ml-2")}>Finish the split above to file</span>
    ) : (
        <Button type="submit" disabled={!canFile} className={mobile ? "h-12 flex-1 text-base" : "min-w-44"}>
            {isPending ? <Spinner size="sm" /> : <>File · <Money amount={netAmount} className="text-current!" /></>}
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
            {/* relative: Radix checkboxes render an absolutely positioned hidden input, which would otherwise escape this scroll area and make the whole page scroll */}
            <div className={cn("relative min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain", mobile ? "px-4 py-5" : "px-8 py-6")}>
                {mobile ? (
                    <div className="flex flex-col items-center gap-1 text-center">
                        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
                        <Money amount={lineItem.amount} className="text-4xl font-semibold tracking-tight text-foreground" />
                        <p className="text-sm text-muted-foreground">
                            {DateFormatter.format(lineItem.date * 1000)} · {lineItem.payment_method}
                            {detail && <span className="block truncate">{detail}</span>}
                        </p>
                        {detailsLink}
                    </div>
                ) : (
                    <div className="flex items-start gap-4">
                        <SourceIcon source={lineItem.source} />
                        <div className="min-w-0 flex-1">
                            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                                {DateFormatter.format(lineItem.date * 1000)} · {lineItem.payment_method}{detail ? ` · ${detail}` : ""}
                            </p>
                            {detailsLink}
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
                    <div className="flex flex-wrap gap-2">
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
                        <Select value={otherSelected ? categoryId : ""} onValueChange={setCategoryId}>
                            <SelectTrigger
                                aria-label="Other categories"
                                className={cn(
                                    "w-auto shrink-0 rounded-full px-3.5 text-sm",
                                    mobile ? "data-[size=default]:h-10" : "data-[size=default]:h-[34px]",
                                    otherSelected && "border-foreground bg-foreground text-white [&_svg:not([class*='text-'])]:text-white"
                                )}
                            >
                                <SelectValue placeholder="More…" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                {otherCategories.map(option => (
                                    <SelectItem key={option.id} value={option.id}>
                                        <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(option.name) }} />
                                        {option.name}
                                    </SelectItem>
                                ))}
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
                    fileTotal={canFile ? netAmount : undefined}
                    onSplit={(id, andFile) => {
                        setSplitIds(ids => [...ids, id]);
                        if (andFile) void file(id);
                    }}
                    onSplitOpenChange={setSplitOpen}
                />

                {showGroupSuggestion && (
                    <div className="flex items-center gap-3 rounded-lg bg-[#F4F6FA] px-4 py-3 text-sm">
                        <span className="flex-1">
                            Suggested for these {groupIds.length}: <span className="font-medium">{groupSuggestion.name}</span>
                            {groupSuggestion.category && <> in <span className="font-medium">{groupSuggestion.category}</span></>}
                            <span className="block text-xs text-muted-foreground">{formatSuggestionSource(groupSuggestion)}</span>
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setName(groupSuggestion.name);
                                if (groupCategoryId) setCategoryId(groupCategoryId);
                            }}
                        >
                            Use
                        </Button>
                    </div>
                )}

                <details className="group rounded-lg border" open={tags.length > 0 || !!dateOverride || isDuplicate || undefined}>
                    <summary className="cursor-pointer select-none px-4 py-3 text-sm text-muted-foreground">
                        More options
                        {(tags.length > 0 || dateOverride || isDuplicate) && <span className="ml-2 text-foreground">· in use</span>}
                    </summary>
                    <div className="space-y-5 border-t p-4">
                        <TagsField
                            id="inbox-tags"
                            tags={tags}
                            tagOptions={existingTags.filter(tag => !tags.some(chosen => chosen.text === tag.name)).map(tag => ({ value: tag.id, label: tag.name }))}
                            isLoading={tagsLoading}
                            onRemoveTag={id => setTags(current => current.filter(tag => tag.id !== id))}
                            onAddTag={option => setTags(current => current.some(tag => tag.text === option.label) ? current : [...current, { id: option.value, text: option.label }])}
                        />
                        <div className="space-y-2">
                            <Label htmlFor="inbox-date" className="text-sm font-medium text-foreground">Date (if not the transaction's)</Label>
                            <Input id="inbox-date" type="date" value={dateOverride} onChange={event => setDateOverride(event.target.value)} className="h-10 text-base" />
                        </div>
                        <label className={cn("flex items-start gap-3 text-sm", linked.length === 0 ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
                            <Checkbox className="mt-0.5" checked={isDuplicate} disabled={linked.length === 0} onCheckedChange={checked => setIsDuplicate(checked === true)} />
                            <span>
                                Same purchase recorded twice
                                <span className="block text-xs text-muted-foreground">Count one of the linked transactions instead of adding them up</span>
                            </span>
                        </label>
                    </div>
                </details>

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

function AllCaughtUp({ onAdd }: { onAdd: () => void }) {
    return (
        <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            <h1 className="text-2xl font-semibold text-foreground">You're all caught up</h1>
            <p className="text-muted-foreground">Everything is filed. Your spending totals are complete.</p>
            <div className="flex gap-4">
                <Link to="/" className="text-primary">See spending →</Link>
                <button type="button" className="text-primary" onClick={onAdd}>Add a cash transaction</button>
            </div>
        </div>
    );
}

export default function InboxPage() {
    const { lineItems: allLineItems, isPending, error, refetch } = useLineItems();
    const isDesktop = useMediaQuery("(min-width: 64rem)");
    const [selectedId, setSelectedId] = useState<string>();
    // Phones open one transaction at a time over the list
    const [sheetOpen, setSheetOpen] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState("All");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");

    const filterCount = [paymentMethod !== "All", !!startDate, !!endDate].filter(Boolean).length;
    const clearFilters = () => {
        setSearch("");
        setPaymentMethod("All");
        setStartDate("");
        setEndDate("");
    };
    const lineItems = useMemo(() => {
        const words = search.trim().toLowerCase();
        return allLineItems.filter(lineItem => {
            const date = DateTime.fromSeconds(lineItem.date, { zone: "utc" }).toISODate() ?? "";
            return (!words || [lineItem.description, lineItem.responsible_party, Math.abs(lineItem.amount).toFixed(2)].some(field => field?.toLowerCase().includes(words)))
                && (paymentMethod === "All" || lineItem.payment_method === paymentMethod)
                && (!startDate || date >= startDate)
                && (!endDate || date <= endDate);
        });
    }, [allLineItems, search, paymentMethod, startDate, endDate]);

    const index = Math.max(0, lineItems.findIndex(lineItem => lineItem.id === selectedId));
    const current = lineItems[index];
    // Move to the next item still in the inbox, wrapping to the top after the last one
    const goToNext = (leaving: string[]) => {
        const remaining = [...lineItems.slice(index + 1), ...lineItems.slice(0, index)];
        const next = remaining.find(lineItem => !leaving.includes(lineItem.id));
        setSelectedId(next?.id);
        if (!next) setSheetOpen(false);
    };

    const addModal = <CreateManualTransactionModal show={addOpen} onHide={() => setAddOpen(false)} />;
    if (isPending && allLineItems.length === 0) {
        return <div className="flex justify-center py-20"><Spinner size="md" /></div>;
    }
    if (allLineItems.length === 0 && !error) {
        return <><AllCaughtUp onAdd={() => setAddOpen(true)} />{addModal}</>;
    }

    const position = `${index + 1} of ${lineItems.length}`;
    const header = (
        <div className="space-y-3 px-4 pb-2 pt-5">
            <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold text-foreground">Inbox</h1>
                <span className="mr-auto text-sm text-muted-foreground" aria-live="polite">
                    {lineItems.length === allLineItems.length ? `${allLineItems.length} to file` : `${lineItems.length} of ${allLineItems.length}`}
                </span>
                <Button type="button" variant="ghost" size="sm" aria-label="Add a cash transaction" title="Add a cash transaction" onClick={() => setAddOpen(true)}>
                    <Plus className="h-4 w-4" />
                </Button>
                {!isDesktop && <SyncButton compact />}
            </div>
            <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input
                        type="search"
                        aria-label="Search the inbox"
                        placeholder="Search"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        className="h-10 pl-9 text-base"
                    />
                </div>
                <Button type="button" variant="outline" size="sm" className="h-10" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
                    <SlidersHorizontal className="h-4 w-4" />
                    {filterCount > 0 ? `Filters (${filterCount})` : "Filters"}
                </Button>
            </div>
            {filtersOpen && (
                <div className="space-y-3 rounded-lg border p-3">
                    <PaymentMethodFilter paymentMethod={paymentMethod} setPaymentMethod={setPaymentMethod} />
                    <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                            <Label htmlFor="inbox-start-date" className="text-sm">From</Label>
                            <Input id="inbox-start-date" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} className="h-10 text-base" />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="inbox-end-date" className="text-sm">To</Label>
                            <Input id="inbox-end-date" type="date" value={endDate} onChange={event => setEndDate(event.target.value)} className="h-10 text-base" />
                        </div>
                    </div>
                    <Button type="button" variant="ghost" size="sm" onClick={clearFilters} disabled={!search && filterCount === 0}>Clear filters</Button>
                </div>
            )}
            {!!error && (
                <div role="alert" className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                    <span className="flex-1">The inbox couldn't be loaded.</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void refetch?.()}>Retry</Button>
                </div>
            )}
        </div>
    );
    const list = lineItems.length > 0 ? (
        <InboxList
            lineItems={lineItems}
            selectedId={isDesktop ? current?.id : undefined}
            onSelect={id => {
                setSelectedId(id);
                setSheetOpen(true);
            }}
        />
    ) : (
        <div className="space-y-3 px-4 py-10 text-center text-muted-foreground">
            <p>No transactions match</p>
            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>
        </div>
    );

    if (isDesktop) {
        return (
            <div className="flex h-dvh">
                <div className="w-[22rem] shrink-0 overflow-y-auto border-r">
                    {header}
                    {list}
                </div>
                <div className="min-w-0 flex-1">
                    {current && (
                        <div className="mx-auto h-full max-w-2xl">
                            <FileForm
                                key={current.id}
                                lineItem={current}
                                lineItems={allLineItems}
                                onDone={goToNext}
                                footerExtras={(
                                    <>
                                        <span className="text-sm text-muted-foreground tabular-nums">{position}</span>
                                        <Button type="button" variant="ghost" className="ml-auto" onClick={() => goToNext([])}>Skip</Button>
                                    </>
                                )}
                            />
                        </div>
                    )}
                </div>
                {addModal}
            </div>
        );
    }

    return (
        <>
            {header}
            {list}
            {sheetOpen && current && (
                <div role="dialog" aria-modal="true" aria-label={transactionText(current).title} className="fixed inset-0 z-40 flex flex-col bg-white">
                    <div className="flex h-12 shrink-0 items-center border-b px-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setSheetOpen(false)}>
                            <ChevronLeft className="h-5 w-5" /> Inbox
                        </Button>
                        <span className="flex-1 pr-16 text-center text-sm text-muted-foreground tabular-nums">{position}</span>
                    </div>
                    <div className="min-h-0 flex-1">
                        <FileForm
                            key={current.id}
                            lineItem={current}
                            lineItems={allLineItems}
                            onDone={goToNext}
                            mobile
                            footerExtras={<Button type="button" variant="ghost" className="h-12 shrink-0 px-5 text-base" onClick={() => goToNext([])}>Skip</Button>}
                        />
                    </div>
                </div>
            )}
            {addModal}
        </>
    );
}
