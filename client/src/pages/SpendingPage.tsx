import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight, Inbox, SlidersHorizontal } from "lucide-react";
import { DateTime } from "luxon";
import React, { Suspense, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { NON_SPENDING_CATEGORIES } from "../components/charts/chart-utils";
import type { CategoryOption, EventInterface } from "@/hooks/useApi";
import { Money } from "../components/Money";
import MultiSelectFilter from "../components/MultiSelectFilter";
import { useCategories, useEvents, useMonthlyBreakdown, usePrefetchPreviousEvents, useUnfiledLineItems } from "../hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "../utils/formatters";

// Charts are only drawn for a year, so recharts (most of this page's code) loads only when one is chosen
const YearCharts = React.lazy(() => import("../components/charts/YearCharts"));

const DayFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

type Unit = "month" | "year";
const NO_EVENTS: EventInterface[] = [];
const NO_CATEGORIES: CategoryOption[] = [];

interface CategoryTotal {
    name: string;
    total: number;
    events: EventInterface[];
}

// The period lives in the URL (?month=2026-11 or ?year=2026), so links and the back button return to it
function usePeriod(): [Unit, DateTime, (unit: Unit, start: DateTime) => void] {
    const [searchParams, setSearchParams] = useSearchParams();
    const year = searchParams.get("year");
    const month = searchParams.get("month");
    const unit: Unit = year ? "year" : "month";
    const parsed = year ? DateTime.fromFormat(year, "yyyy", { zone: "utc" }) : month ? DateTime.fromFormat(month, "yyyy-MM", { zone: "utc" }) : null;
    const start = parsed?.isValid ? parsed : DateTime.utc().startOf(unit);
    const setPeriod = (nextUnit: Unit, nextStart: DateTime) => {
        const next = new URLSearchParams(searchParams);
        next.delete("year");
        next.delete("month");
        next.set(nextUnit, nextStart.toFormat(nextUnit === "year" ? "yyyy" : "yyyy-MM"));
        setSearchParams(next, { replace: true });
    };
    return [unit, start, setPeriod];
}

// "Sep–Oct" (or "Sep 2025–Feb 2026" across years) for the months an average or a rate is based on
function monthRange(months: DateTime[]) {
    if (months.length === 0) return { label: "", count: 0 };
    const [first, last] = [months[0], months[months.length - 1]];
    const format = first.year === last.year ? "LLL" : "LLL yyyy";
    const label = first.equals(last) ? first.toFormat("LLL") : `${first.toFormat(format)}–${last.toFormat(format)}`;
    return { label, count: months.length };
}

function PeriodStepper({ unit, start, onChange }: { unit: Unit; start: DateTime; onChange: (start: DateTime) => void }) {
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerYear, setPickerYear] = useState(start.year);
    const today = DateTime.utc();
    const choose = (next: DateTime) => {
        onChange(next.startOf(unit));
        setPickerOpen(false);
    };
    const isCurrent = start.hasSame(DateTime.utc(), unit);
    const step = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-gray-100 hover:text-foreground disabled:opacity-30";
    return (
        <div className="flex items-center sm:gap-1">
            <button type="button" className={step} aria-label={`Previous ${unit}`} onClick={() => onChange(start.minus({ [unit]: 1 }))}>
                <ChevronLeft className="h-5 w-5" />
            </button>
            <Popover open={pickerOpen} onOpenChange={open => { setPickerYear(start.year); setPickerOpen(open); }}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        className="min-h-11 w-20 whitespace-nowrap rounded-md text-center font-medium text-foreground hover:bg-gray-100 sm:w-32"
                        aria-label={`Choose ${unit}, ${start.toFormat(unit === "year" ? "yyyy" : "LLLL yyyy")}`}
                    >
                        <span className="sm:hidden">{start.toFormat(unit === "year" ? "yyyy" : "LLL yyyy")}</span>
                        <span className="hidden sm:inline">{start.toFormat(unit === "year" ? "yyyy" : "LLLL yyyy")}</span>
                    </button>
                </PopoverTrigger>
                <PopoverContent className="w-64 space-y-2 p-3">
                    <select
                        aria-label="Choose year"
                        value={pickerYear}
                        className="h-11 w-full rounded-md border bg-white px-3 text-base"
                        onChange={event => {
                            const year = Number(event.target.value);
                            if (unit === "year") choose(start.set({ year }));
                            else setPickerYear(year);
                        }}
                    >
                        {Array.from({ length: today.year - 1969 }, (_, i) => <option key={i}>{today.year - i}</option>)}
                    </select>
                    {unit === "month" && (
                        <div className="grid grid-cols-3 gap-1">
                            {Array.from({ length: 12 }, (_, index) => {
                                const month = start.set({ year: pickerYear, month: index + 1 });
                                return (
                                    <button
                                        type="button" key={index} disabled={month > today} aria-pressed={month.hasSame(start, "month")}
                                        className="h-11 rounded-md hover:bg-gray-100 disabled:opacity-30 aria-pressed:bg-primary-dark aria-pressed:text-white"
                                        onClick={() => choose(month)}
                                    >{month.toFormat("LLL")}</button>
                                );
                            })}
                        </div>
                    )}
                </PopoverContent>
            </Popover>
            <button type="button" className={step} aria-label={`Next ${unit}`} disabled={isCurrent} onClick={() => onChange(start.plus({ [unit]: 1 }))}>
                <ChevronRight className="h-5 w-5" />
            </button>
        </div>
    );
}

function ExpenseLink({ event, search, showCategory, showYear }: { event: EventInterface; search: string; showCategory?: boolean; showYear?: boolean }) {
    const categoryColor = useCategoryColor();
    return (
        <Link to={`/events/${event.id}${search}`} className="flex items-center gap-3 py-2 text-sm no-underline hover:bg-gray-50">
            {showCategory && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(event.category) }} aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate text-foreground">
                {event.name}
                {showCategory && <span className="ml-2 text-muted-foreground">{event.category}</span>}
            </span>
            <span className="shrink-0 text-muted-foreground">{(showYear ? DateFormatter : DayFormatter).format(event.date * 1000)}</span>
            <Money amount={event.amount} className="w-20 shrink-0 text-right text-foreground" />
        </Link>
    );
}

function CategoryRow({ category, max, color, note, search, showYear }: { category: CategoryTotal; max: number; color: string; note?: string; search: string; showYear: boolean }) {
    const [open, setOpen] = useState(false);
    const width = max > 0 ? Math.max(0, category.total) / max * 100 : 0;

    return (
        <li className="border-b last:border-b-0">
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full px-5 py-4 text-left hover:bg-gray-50">
                <div className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                    <span className="flex-1 font-medium text-foreground">{category.name}</span>
                    {note && <span className="hidden text-sm tabular-nums text-muted-foreground sm:inline">{note}</span>}
                    <Money amount={category.total} className="w-24 text-right font-medium text-foreground" />
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
                </div>
                <div className="ml-5 mr-7 mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full" style={{ width: `${width}%`, background: color }} />
                </div>
            </button>
            {open && (
                <ul className="pb-2 pl-10 pr-12">
                    {category.events.map(event => <li key={event.id}><ExpenseLink event={event} search={search} showYear={showYear} /></li>)}
                </ul>
            )}
        </li>
    );
}

export default function SpendingPage() {
    const [unit, start, setPeriod] = usePeriod();
    const [searchParams] = useSearchParams();
    const end = start.endOf(unit);
    const eventsQuery = useEvents(start.toUnixInteger(), end.toUnixInteger());
    const isEventsError = eventsQuery.isError;
    const categoriesQuery = useCategories();
    const isCategoriesError = categoriesQuery.isError;
    const isLoadingEvents = eventsQuery.isPending || (eventsQuery.isPlaceholderData && !isEventsError);
    const isLoadingData = isLoadingEvents || categoriesQuery.isPending;
    const isSpendingDataError = isEventsError || isCategoriesError;
    const events = isLoadingData || isSpendingDataError ? NO_EVENTS : eventsQuery.data ?? NO_EVENTS;
    const previousStart = start.minus({ [unit]: 1 }).startOf(unit);
    const previousEnd = previousStart.endOf(unit);
    usePrefetchPreviousEvents(previousStart.toUnixInteger(), previousEnd.toUnixInteger());
    const { data: breakdown = {} } = useMonthlyBreakdown();
    const allCategories = categoriesQuery.data ?? NO_CATEGORIES;
    const unfiledQuery = useUnfiledLineItems();
    const unfiledLineItems = unfiledQuery.data ?? [];
    const categoryColor = useCategoryColor();
    const isCurrent = start.hasSame(DateTime.utc(), unit);
    const periodName = unit === "year" ? start.toFormat("yyyy") : start.toFormat("LLLL");

    const [listMode, setListMode] = useState<"category" | "date">("category");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [tag, setTag] = useState("");
    // Null means every spending category, so new categories are included until the user narrows the list
    const [chosenCategories, setChosenCategories] = useState<string[] | null>(null);
    const categoryNames = useMemo(() => allCategories.map(category => category.name), [allCategories]);
    const spendingCategories = useMemo(
        () => chosenCategories ?? categoryNames.filter(name => !NON_SPENDING_CATEGORIES.includes(name)),
        [chosenCategories, categoryNames]
    );
    const rentIncluded = spendingCategories.includes("Rent");
    const filterCount = (tag.trim() ? 1 : 0) + (chosenCategories ? 1 : 0);

    const unfiled = unfiledLineItems.filter(lineItem => DateTime.fromSeconds(lineItem.date, { zone: "utc" }).hasSame(start, unit)).length;

    const { categories, total, income, cashFlow, averageMonth, averageBasis, monthsInPeriod, spendingEvents } = useMemo(() => {
        const words = tag.trim().toLowerCase();
        const tagged = events.filter(event => !words || (event.tags ?? []).some(eventTag => eventTag.toLowerCase().includes(words)));
        const counted = tagged.filter(event => spendingCategories.includes(event.category));
        const byName = new Map<string, CategoryTotal>();
        counted.forEach(event => {
            const entry = byName.get(event.category) ?? { name: event.category, total: 0, events: [] };
            entry.total += event.amount;
            entry.events.push(event);
            byName.set(event.category, entry);
        });
        // Months with data, from the breakdown, which fills months with no spending in a category as zero
        const monthsWithData = [...new Set(Object.values(breakdown).flat().map(entry => entry.date))]
            .map(date => DateTime.fromFormat(date, "M-yyyy", { zone: "utc" }))
            .sort((a, b) => a.toMillis() - b.toMillis());
        const monthsBefore = monthsWithData.filter(month => month < start).map(month => month.toFormat("M-yyyy"));
        const monthsInPeriod = monthsWithData.filter(month => month >= start && month <= end);
        const spentBefore = spendingCategories.reduce((sum, name) => sum + (breakdown[name] ?? [])
            .filter(entry => monthsBefore.includes(entry.date)).reduce((categorySum, entry) => categorySum + entry.amount, 0), 0);
        return {
            categories: [...byName.values()].sort((a, b) => b.total - a.total),
            total: counted.reduce((sum, event) => sum + event.amount, 0),
            income: tagged.filter(event => event.category === "Income").reduce((sum, event) => sum + event.amount, 0),
            // Everything in and out, so negative means more came in than went out
            cashFlow: tagged.reduce((sum, event) => sum + event.amount, 0),
            averageMonth: monthsBefore.length ? spentBefore / monthsBefore.length : undefined,
            averageBasis: monthRange(monthsBefore.map(month => DateTime.fromFormat(month, "M-yyyy", { zone: "utc" }))),
            monthsInPeriod,
            spendingEvents: [...counted].sort((a, b) => b.date - a.date),
        };
    }, [events, breakdown, start, end, tag, spendingCategories]);

    const max = Math.max(...categories.map(category => category.total), 0);
    // A year's monthly figure divides by the months it has data for, so history starting mid-year isn't diluted
    const monthsCounted = unit === "month" ? 1 : monthsInPeriod.length || 1;
    // A period still in progress, or with transactions left to file, would always look cheaper than average,
    // and an average of a single month is too thin to call a month more or less than usual
    const isComplete = !isCurrent && unfiledQuery.isSuccess && unfiled === 0;
    const diff = averageMonth === undefined || !isComplete || unit === "year" || averageBasis.count < 2 || tag.trim() ? undefined : total - averageMonth;
    const linkSearch = `?${searchParams.toString() || `month=${start.toFormat("yyyy-MM")}`}`;
    const inboxSearch = `?from=${start.toFormat("yyyy-MM-dd")}&to=${end.toFormat("yyyy-MM-dd")}`;

    return (
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 md:px-8 md:py-10">
            <div className="space-y-3">
                <div className="flex items-center gap-3">
                    <h1 className="mr-auto text-xl font-semibold text-foreground">Spending</h1>
                    <Segmented label="Period" value={unit} options={[["month", "Month"], ["year", "Year"]]} onChange={nextUnit => setPeriod(nextUnit, start.startOf(nextUnit))} />
                </div>
                <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                    <PeriodStepper unit={unit} start={start} onChange={nextStart => setPeriod(unit, nextStart)} />
                    <div className="ml-auto flex items-center gap-1 sm:gap-2">
                        <button
                            type="button"
                            aria-pressed={!rentIncluded}
                            onClick={() => setChosenCategories(rentIncluded ? spendingCategories.filter(name => name !== "Rent") : [...spendingCategories, "Rent"])}
                            className={cn("h-11 w-28 whitespace-nowrap rounded-full border text-sm sm:w-36", rentIncluded ? "bg-white text-foreground" : "border-foreground bg-foreground text-white")}
                        >
                            {rentIncluded ? "Exclude rent" : "Rent excluded ✕"}
                        </button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-11 w-11 px-0 sm:w-auto sm:px-4"
                            aria-label={filterCount ? `Filters (${filterCount})` : "Filters"}
                            aria-expanded={filtersOpen}
                            onClick={() => setFiltersOpen(!filtersOpen)}
                        >
                            {/* Icon only on phones to keep the control row compact. */}
                            <SlidersHorizontal className="h-4 w-4" /><span className="hidden sm:inline">{filterCount ? `Filters (${filterCount})` : "Filters"}</span>
                        </Button>
                    </div>
                </div>
            </div>
            {filtersOpen && (
                <div className="space-y-3 rounded-lg border p-4">
                    <div className="space-y-1">
                        <Label htmlFor="spending-tag">Tag</Label>
                        <Input id="spending-tag" type="search" placeholder="Any tag" value={tag} onChange={event => setTag(event.target.value)} className="h-10 text-base" />
                    </div>
                    <MultiSelectFilter
                        label="Categories"
                        options={categoryNames.map(name => ({ id: name, name }))}
                        selected={spendingCategories}
                        onChange={setChosenCategories}
                    />
                    <Button type="button" variant="ghost" size="sm" disabled={!filterCount} onClick={() => { setTag(""); setChosenCategories(null); }}>
                        Clear filters
                    </Button>
                    <p className="text-sm text-muted-foreground">Category filters affect spending and its average. Tag filters apply to every total. Money in and savings include every category.</p>
                </div>
            )}

            {unfiled > 0 && (
                <Link to={`/inbox${inboxSearch}`} className="flex items-center gap-3 rounded-lg bg-[#F4F6FA] px-4 py-3 text-sm text-foreground no-underline hover:bg-[#EDF0F6]">
                    <Inbox className="h-4 w-4 shrink-0 text-primary" />
                    <span className="flex-1">
                        <strong className="font-semibold">{unfiled} unfiled</strong> from {periodName} · totals incomplete
                    </span>
                    <span className="shrink-0 font-medium text-primary">File them →</span>
                </Link>
            )}
            {unfiledQuery.isError && <div role="alert" className="flex items-center gap-3 rounded-lg bg-[#F4F6FA] px-4 py-3 text-sm text-foreground"><span className="flex-1">Could not check for unfiled transactions in {periodName}.</span><Button type="button" variant="outline" size="sm" onClick={() => unfiledQuery.refetch()}>Try again</Button></div>}

            <section aria-label="Summary">
                <p className="text-sm text-muted-foreground">Filed spending in {periodName}{isCurrent ? " so far" : ""}{rentIncluded ? "" : ", excluding rent"}</p>
                <div className="mt-1 text-5xl font-semibold tracking-tight text-foreground">
                    {isLoadingData ? <Spinner size="md" /> : isSpendingDataError ? "—" : <Money amount={total} />}
                </div>
                {isSpendingDataError && <div role="alert" className="mt-2 flex items-center gap-3 text-sm text-red-700"><span>{isEventsError ? `Could not load expenses for ${periodName}.` : "Could not load spending categories."}</span><Button type="button" variant="outline" size="sm" onClick={() => { if (isEventsError) void eventsQuery.refetch(); if (isCategoriesError) void categoriesQuery.refetch(); }}>Try again</Button></div>}
                {!isLoadingData && !isSpendingDataError && <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                    {unit === "year" && monthsInPeriod.length > 0 && (
                        <span>{CurrencyFormatter.format(total / monthsCounted)} a month ({monthRange(monthsInPeriod).label})</span>
                    )}
                    {averageMonth !== undefined && diff === undefined && unit === "month" && !tag.trim() && (
                        <span>An average month is {CurrencyFormatter.format(averageMonth)} ({averageBasis.label})</span>
                    )}
                    {diff !== undefined && (
                        <span>
                            <span className={diff > 0 ? "font-medium text-amber-700" : "font-medium text-emerald-700"}>
                                {CurrencyFormatter.format(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                            </span>{" "}
                            than an average month ({CurrencyFormatter.format(averageMonth ?? 0)}, {averageBasis.label})
                        </span>
                    )}
                    {income < 0 && <span>Money in <Money amount={income} className="font-medium" /></span>}
                    {/* Spelled out rather than signed: "+$X" vs "$X" was too easy to misread as both being good */}
                    {events.length > 0 && (cashFlow <= 0
                        ? <span>Saved <span className="font-medium text-emerald-700">{CurrencyFormatter.format(-cashFlow)}</span></span>
                        : <span>Spent <span className="font-medium text-amber-700">{CurrencyFormatter.format(cashFlow)}</span> more than came in</span>)}
                    {events.length > 0 && chosenCategories && (
                        <span className="basis-full text-xs">{rentIncluded ? "Cash flow includes all categories." : "Cash flow includes rent."}</span>
                    )}
                </div>}
            </section>

            {unit === "year" && !isLoadingData && !isSpendingDataError && <Suspense fallback={<div className="flex justify-center py-10"><Spinner size="md" /></div>}><YearCharts breakdown={breakdown} categories={spendingCategories} year={start.toFormat("yyyy")} events={events} /></Suspense>}

            <section aria-label="Expenses" className="overflow-hidden rounded-xl border bg-white">
                <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
                    <h2 className="font-semibold text-foreground">Expenses</h2>
                    <Segmented label="Group expenses" value={listMode} options={[["category", "By category"], ["date", "By date"]]} onChange={mode => setListMode(mode)} />
                </div>
                {isSpendingDataError ? <p role="status" className="px-5 py-10 text-center text-muted-foreground">Expenses could not be loaded.</p> : spendingEvents.length === 0 && !isLoadingData ? (
                    <p className="px-5 py-10 text-center text-muted-foreground">Nothing filed for {periodName}{filterCount ? " that matches the filters" : " yet"}.</p>
                ) : isLoadingData ? (
                    <div className="flex justify-center py-10"><Spinner size="md" /></div>
                ) : listMode === "category" ? (
                    <ul>
                        {categories.map(category => (
                            <CategoryRow
                                key={category.name}
                                category={category}
                                max={max}
                                color={categoryColor(category.name)}
                                note={unit === "year" ? `${CurrencyFormatter.format(category.total / monthsCounted)} a month` : undefined}
                                search={linkSearch}
                                showYear={unit === "year"}
                            />
                        ))}
                    </ul>
                ) : (
                    <ul className="px-5 py-2">
                        {spendingEvents.map(event => <li key={event.id}><ExpenseLink event={event} search={linkSearch} showCategory showYear={unit === "year"} /></li>)}
                    </ul>
                )}
            </section>
        </div>
    );
}
