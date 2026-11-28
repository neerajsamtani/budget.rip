import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyFormatter } from "@/utils/formatters";
import { DateTime } from "luxon";
import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Filter, Pencil, Plus, X } from "lucide-react";
import CreateEventModal from "../components/CreateEventModal";
import CreateManualTransactionModal from "../components/CreateManualTransactionModal";
import CreateSplitwiseExpenseModal from "../components/CreateSplitwiseExpenseModal";
import LineItem, { LineItemCard } from "../components/LineItem";
import PaymentMethodFilter from "../components/PaymentMethodFilter";
import { PageContainer, PageHeader } from "../components/ui/layout";
import { Body, H1 } from "../components/ui/typography";
import { LineItemInterface, useLineItems, useLineItemsDispatch } from "../contexts/LineItemsContext";
import { useAcceptEventSuggestion, useCategories, useRejectEventSuggestion } from "../hooks/useApi";
import { useEventCreatedToast } from "../hooks/useEventCreatedToast";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { formatSuggestionSource } from "../utils/stringHelpers";
import { showErrorToast } from "../utils/toast-helpers";

interface EventSuggestionReviewProps extends Pick<LineItemInterface, "description" | "source" | "responsible_party"> {
    lineItemId: string;
    suggestion: NonNullable<LineItemInterface["event_suggestion"]>;
}

// Memoized, and given only the fields it reads rather than the line item (which toggling replaces),
// so selecting rows doesn't re-render any suggestion.
const EventSuggestionReview = React.memo(function EventSuggestionReview({ lineItemId, description, source, responsible_party, suggestion }: EventSuggestionReviewProps) {
    const [name, setName] = useState(suggestion.name);
    const [categoryId, setCategoryId] = useState(suggestion.category_id ?? "");
    const [editing, setEditing] = useState(false);
    const reasonId = useId();
    const nameId = useId();
    const categoryLabelId = useId();
    const { data: categories = [], isPending: categoriesPending, isError: categoriesError } = useCategories();
    const acceptSuggestion = useAcceptEventSuggestion();
    const rejectSuggestion = useRejectEventSuggestion();
    const lineItemsDispatch = useLineItemsDispatch();
    const announceEvent = useEventCreatedToast();

    const canAccept = Boolean(name.trim() && categoryId);
    // Until categories arrive, offer the suggested one so the summary and picker still show it.
    const categoryOptions = categories.length > 0 || !suggestion.category_id
        ? categories
        : [{ id: suggestion.category_id, name: suggestion.category ?? "" }];
    const category = categoryOptions.find(option => option.id === categoryId);
    const categoryStatus = categoriesError ? "Categories couldn't be loaded" : categoriesPending ? "Loading categories…" : undefined;

    const accept = async () => {
        setEditing(false);
        try {
            const event = await acceptSuggestion.mutateAsync({ suggestionId: suggestion.id, name: name.trim(), categoryId });
            lineItemsDispatch({ type: "remove_line_items", lineItemIds: [lineItemId] });
            // Correcting a hint's suggestion would only add a rule that the hint outranks.
            const corrected = suggestion.source !== "event_hint" && (name.trim() !== suggestion.name || categoryId !== suggestion.category_id);
            announceEvent(event.name, [{ source, responsible_party }], category, corrected);
        } catch (error) {
            showErrorToast(error);
        }
    };

    const reject = async () => {
        try {
            await rejectSuggestion.mutateAsync(suggestion.id);
            lineItemsDispatch({ type: "dismiss_event_suggestion", lineItemId });
        } catch (error) {
            showErrorToast(error);
        }
    };

    const isPending = acceptSuggestion.isPending || rejectSuggestion.isPending;
    return (
        <div role="group" aria-label={`Suggested event for ${description}`} className="flex min-w-0 flex-wrap items-center gap-1.5">
            {/* Narrow cards wrap the buttons below the summary rather than truncate the name */}
            <div className="min-w-48 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-foreground">{name.trim() || "Untitled"}</span>
                    <Badge className={`text-xs ${category ? "border bg-muted text-foreground" : "border-dashed bg-white text-muted-foreground"}`}>
                        {category?.name ?? "Needs a category"}
                    </Badge>
                </div>
                <p id={reasonId} className="truncate text-xs text-muted-foreground">Suggested · {formatSuggestionSource(suggestion)}</p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <Button
                    aria-label={`Accept suggestion for ${description}`}
                    title={canAccept ? undefined : "Choose a category first"}
                    size="sm"
                    variant="secondary"
                    onClick={() => void accept()}
                    disabled={!canAccept || isPending}
                >
                    {acceptSuggestion.isPending ? <Spinner size="sm" /> : "Accept"}
                </Button>
                <Popover open={editing} onOpenChange={setEditing}>
                    <PopoverTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit suggestion for ${description}`} title="Edit" disabled={isPending}>
                            <Pencil className="h-4 w-4" />
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 bg-white" aria-label={`Edit suggested event for ${description}`}>
                        <form
                            className="space-y-3"
                            onSubmit={event => {
                                event.preventDefault();
                                if (canAccept && !isPending) void accept();
                            }}
                        >
                            <div className="space-y-1">
                                <Label htmlFor={nameId}>Event name</Label>
                                <Input id={nameId} value={name} onChange={event => setName(event.target.value)} className="bg-white" />
                            </div>
                            <div className="space-y-1">
                                <Label id={categoryLabelId}>Category</Label>
                                <Select value={categoryId} onValueChange={setCategoryId}>
                                    <SelectTrigger aria-labelledby={categoryLabelId} aria-describedby={reasonId} className="w-full bg-white">
                                        <SelectValue placeholder="Choose a category">{category?.name}</SelectValue>
                                    </SelectTrigger>
                                    <SelectContent className="bg-white border">
                                        {categoryStatus && <SelectItem value="__category_status" disabled>{categoryStatus}</SelectItem>}
                                        {categoryOptions.map(option => (
                                            <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>Done</Button>
                                <Button type="submit" size="sm" disabled={!canAccept || isPending}>Create event</Button>
                            </div>
                        </form>
                    </PopoverContent>
                </Popover>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Dismiss suggestion for ${description}`}
                    title="Dismiss"
                    onClick={() => void reject()}
                    disabled={isPending}
                >
                    <X className="h-4 w-4" />
                </Button>
            </div>
        </div>
    );
});

function suggestionFor(lineItem: LineItemInterface) {
    return lineItem.event_suggestion
        ? <EventSuggestionReview
            key={lineItem.event_suggestion.id}
            lineItemId={lineItem.id}
            description={lineItem.description}
            source={lineItem.source}
            responsible_party={lineItem.responsible_party}
            suggestion={lineItem.event_suggestion}
        />
        : null;
}

export default function LineItemsToReviewPage() {
    const [eventModalShow, setEventModalShow] = useState(false);
    const [manualTransactionModalShow, setManualTransactionModalShow] = useState(false);
    const [splitwiseExpenseModalShow, setSplitwiseExpenseModalShow] = useState(false);
    const [addMenuOpen, setAddMenuOpen] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("All");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const { lineItems, isPending, error, refetch } = useLineItems();
    const lineItemsDispatch = useLineItemsDispatch();
    // Render one layout, not both hidden by CSS: each suggestion's category picker is costly to render.
    const showTable = useMediaQuery("(min-width: 80rem)"); // Tailwind's xl breakpoint, in rem like the page's xl: classes
    const allLineItems = lineItems ?? [];
    const selectedLineItems = allLineItems.filter(lineItem => lineItem.isSelected);
    const total = selectedLineItems.reduce((prev, cur) => prev + cur.amount, 0);

    const hasFilters = Boolean(search.trim() || paymentMethod !== "All" || startDate || endDate);
    const activeFilterCount = [Boolean(search.trim()), paymentMethod !== "All", Boolean(startDate), Boolean(endDate)].filter(Boolean).length;

    const visibleLineItems = useMemo(() => {
        const normalizedSearch = search.trim().toLowerCase();
        return allLineItems.filter(lineItem => {
            const matchesSearch = !normalizedSearch
                || [lineItem.description, lineItem.responsible_party]
                    .filter(Boolean)
                    .some(value => value.toLowerCase().includes(normalizedSearch));
            const matchesPaymentMethod = paymentMethod === "All" || lineItem.payment_method === paymentMethod;
            const date = DateTime.fromSeconds(lineItem.date, { zone: "utc" }).toISODate() || "";
            const matchesStartDate = !startDate || date >= startDate;
            const matchesEndDate = !endDate || date <= endDate;
            return matchesSearch && matchesPaymentMethod && matchesStartDate && matchesEndDate;
        });
    }, [allLineItems, endDate, paymentMethod, search, startDate]);

    const visibleIds = useMemo(() => new Set(visibleLineItems.map(lineItem => lineItem.id)), [visibleLineItems]);
    const hiddenSelectionCount = selectedLineItems.filter(lineItem => !visibleIds.has(lineItem.id)).length;

    const handleToggle = useCallback((lineItemId: string) => {
        lineItemsDispatch({ type: "toggle_line_item_select", lineItemId });
    }, [lineItemsDispatch]);

    const handleKeyDown = useCallback((event) => {
        const target = event.target;
        const targetElement = target instanceof HTMLElement ? target : null;
        const isCheckbox = !!targetElement?.closest("[role='checkbox']");
        const isInteractiveTarget = !isCheckbox
            && !!targetElement?.closest("button, input, textarea, select, a, [role='menuitem'], [role='combobox'], [role='textbox'], [contenteditable='true']");

        if (event.key === 'Enter' && !event.defaultPrevented && !isInteractiveTarget && selectedLineItems.length > 0 && !eventModalShow && !manualTransactionModalShow && !splitwiseExpenseModalShow) {
            // Radix renders the checkbox as a button. Prevent its native Enter
            // activation from toggling the selection while opening the modal.
            if (isCheckbox) event.preventDefault();
            setEventModalShow(true);
        }
    }, [selectedLineItems.length, eventModalShow, manualTransactionModalShow, splitwiseExpenseModalShow]);

    useEffect(() => {
        // Capture the shortcut before Radix Checkbox consumes Enter.
        document.addEventListener('keydown', handleKeyDown, true);

        // Cleanup the event listener on component unmount
        return () => {
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [handleKeyDown]); // Re-run effect if handleKeyDown changes

    return (
        <PageContainer>
            <PageHeader>
                <H1>Review Line Items</H1>
                <Body className="text-muted-foreground">
                    Review and categorize your recent transactions
                </Body>
            </PageHeader>

            <div className="space-y-4 pb-28">
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-muted-foreground" aria-live="polite">
                            <span className="font-semibold text-foreground">{visibleLineItems.length}</span> of {allLineItems.length} to review
                        </p>
                        <div className="xl:hidden">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setFiltersOpen(open => !open)}
                                aria-expanded={filtersOpen}
                                aria-controls="review-filters"
                            >
                                <Filter className="h-4 w-4" />
                                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                                {filtersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </Button>
                        </div>
                    </div>

                    <div id="review-filters" className={`${filtersOpen ? "block" : "hidden"} xl:block rounded-lg border bg-white p-3`}>
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                            <div className="space-y-1">
                                <Label htmlFor="review-search" className="text-sm font-medium text-foreground">Search</Label>
                                <Input
                                    id="review-search"
                                    type="search"
                                    value={search}
                                    onChange={event => setSearch(event.target.value)}
                                    placeholder="Description or responsible party"
                                    aria-label="Search review transactions"
                                />
                            </div>
                            <PaymentMethodFilter paymentMethod={paymentMethod} setPaymentMethod={setPaymentMethod} />
                            <div className="space-y-1">
                                <Label htmlFor="review-start-date" className="text-sm font-medium text-foreground">Start date</Label>
                                <Input id="review-start-date" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="review-end-date" className="text-sm font-medium text-foreground">End date</Label>
                                <Input id="review-end-date" type="date" value={endDate} onChange={event => setEndDate(event.target.value)} />
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setSearch("");
                                    setPaymentMethod("All");
                                    setStartDate("");
                                    setEndDate("");
                                }}
                                disabled={!hasFilters}
                            >
                                Clear filters
                            </Button>
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-semantic-error/30 bg-red-50 p-3 text-sm text-semantic-error" role="alert">
                        <span>Review transactions could not be loaded. Your current selection was kept.</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => void refetch?.()}>
                            Retry
                        </Button>
                    </div>
                )}

                {!showTable && (
                    <div className="rounded-xl bg-white shadow-sm border overflow-hidden">
                        {isPending ? (
                            <div className="flex justify-center py-8">
                                <Spinner size="md" className="text-muted-foreground" />
                            </div>
                        ) : error ? (
                            <div className="p-4 text-center text-semantic-error">Unable to display review transactions.</div>
                        ) : visibleLineItems.length > 0 ? (
                            visibleLineItems.map(lineItem => (
                                <LineItemCard
                                    key={lineItem.id}
                                    lineItem={lineItem}
                                    showCheckBox={true}
                                    isChecked={!!lineItem.isSelected}
                                    handleToggle={() => handleToggle(lineItem.id)}
                                    detailPath={`/line_items/${lineItem.id}?returnTo=${encodeURIComponent("/review")}`}
                                    suggestion={suggestionFor(lineItem)}
                                />
                            ))
                        ) : allLineItems.length > 0 && hasFilters ? (
                            <div className="space-y-3 p-4 text-center text-muted-foreground">
                                <p>No matching transactions</p>
                                <Button type="button" variant="secondary" size="sm" onClick={() => {
                                    setSearch("");
                                    setPaymentMethod("All");
                                    setStartDate("");
                                    setEndDate("");
                                }}>Clear filters</Button>
                            </div>
                        ) : allLineItems.length === 0 ? (
                            <div className="p-4 text-center text-muted-foreground">All caught up</div>
                        ) : (
                            <div className="p-4 text-center text-muted-foreground">
                                No matching transactions
                            </div>
                        )}
                    </div>
                )}

                {showTable && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Select</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>Transaction</TableHead>
                                <TableHead>Suggested event</TableHead>
                                <TableHead className="text-right">Amount</TableHead>
                                <TableHead className="w-12 text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isPending ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center py-8">
                                        <Spinner size="md" className="text-muted-foreground mx-auto" />
                                    </TableCell>
                                </TableRow>
                            ) : error ? (
                                <TableRow><TableCell colSpan={6} className="text-center text-semantic-error">Unable to display review transactions.</TableCell></TableRow>
                            ) : visibleLineItems.length > 0 ? (
                                visibleLineItems.map(lineItem => (
                                    <LineItem
                                        key={lineItem.id}
                                        lineItem={lineItem}
                                        showCheckBox={true}
                                        isChecked={!!lineItem.isSelected}
                                        onToggle={handleToggle}
                                        detailPath={`/line_items/${lineItem.id}?returnTo=${encodeURIComponent("/review")}`}
                                        suggestion={suggestionFor(lineItem)}
                                    />
                                ))
                            ) : allLineItems.length > 0 && hasFilters ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                                        <div className="flex flex-col items-center gap-3"><span>No matching transactions</span><Button type="button" variant="secondary" size="sm" onClick={() => { setSearch(""); setPaymentMethod("All"); setStartDate(""); setEndDate(""); }}>Clear filters</Button></div>
                                    </TableCell>
                                </TableRow>
                            ) : allLineItems.length === 0 ? (
                                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">All caught up</TableCell></TableRow>
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                                        No matching transactions
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                )}
            </div>

            <CreateManualTransactionModal
                show={manualTransactionModalShow}
                onHide={() => setManualTransactionModalShow(false)}
            />
            <CreateSplitwiseExpenseModal
                show={splitwiseExpenseModalShow}
                onHide={() => setSplitwiseExpenseModalShow(false)}
                selectedLineItems={selectedLineItems}
            />
            <CreateEventModal
                show={eventModalShow}
                onHide={() => setEventModalShow(false)}
            />

            <div className="fixed bottom-0 left-0 right-0 z-40 border-t bg-white px-3 py-2 shadow-lg safe-area-bottom">
                <div className="container mx-auto max-w-7xl">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                                {selectedLineItems.length > 0 ? `${selectedLineItems.length} selected` : "Select transactions to create an event"}
                            </p>
                            {selectedLineItems.length > 0 && (
                                <p className="text-sm tabular-nums text-muted-foreground">
                                    Selected total: {CurrencyFormatter.format(total)}
                                </p>
                            )}
                            {hiddenSelectionCount > 0 && (
                                <p className="text-xs text-muted-foreground">{hiddenSelectionCount} selected hidden by filters</p>
                            )}
                        </div>
                        <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-1">
                            {selectedLineItems.length > 0 && (
                                <Button type="button" onClick={() => lineItemsDispatch({ type: "clear_line_item_selection" })} variant="ghost" size="sm" className="px-2 text-sm">
                                    Clear selection
                                </Button>
                            )}
                            <Popover open={addMenuOpen} onOpenChange={setAddMenuOpen}>
                                <PopoverTrigger asChild>
                                    <Button type="button" variant="secondary" size="sm" className="px-2 text-sm" aria-label="Add transaction">
                                        <Plus className="h-4 w-4" />
                                        Add
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-64 p-2">
                                    <div className="flex flex-col gap-1">
                                        <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={() => { setAddMenuOpen(false); setEventModalShow(false); setSplitwiseExpenseModalShow(false); setManualTransactionModalShow(true); }}>
                                            Create manual transaction
                                        </Button>
                                        <Button type="button" variant="ghost" size="sm" className="justify-start" disabled={selectedLineItems.length === 0} onClick={() => { setAddMenuOpen(false); setEventModalShow(false); setManualTransactionModalShow(false); setSplitwiseExpenseModalShow(true); }}>
                                            Create Splitwise expense
                                        </Button>
                                    </div>
                                </PopoverContent>
                            </Popover>
                            <Button type="button" onClick={() => { setManualTransactionModalShow(false); setSplitwiseExpenseModalShow(false); setEventModalShow(true); }} size="sm" className="px-2 text-sm" disabled={selectedLineItems.length === 0}>
                                Create event<span className="hidden sm:inline"> (↵)</span>
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </PageContainer>
    )
}
