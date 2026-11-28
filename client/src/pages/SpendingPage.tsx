import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight, Inbox, SlidersHorizontal } from "lucide-react";
import { DateTime } from "luxon";
import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { NON_SPENDING_CATEGORIES } from "../components/charts/chart-utils";
import YearCharts from "../components/charts/YearCharts";
import { EventInterface } from "../components/Event";
import { Money } from "../components/Money";
import MultiSelectFilter from "../components/MultiSelectFilter";
import { useLineItems } from "../contexts/LineItemsContext";
import { useCategories, useEvents, useMonthlyBreakdown } from "../hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "../utils/formatters";

type Unit = "month" | "year";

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

function PeriodStepper({ unit, start, onChange }: { unit: Unit; start: DateTime; onChange: (start: DateTime) => void }) {
    const isCurrent = start.hasSame(DateTime.utc(), unit);
    const step = "flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-gray-100 hover:text-foreground disabled:opacity-30";
    return (
        <div className="flex items-center gap-1">
            <button type="button" className={step} aria-label={`Previous ${unit}`} onClick={() => onChange(start.minus({ [unit]: 1 }))}>
                <ChevronLeft className="h-5 w-5" />
            </button>
            <span className="w-20 text-center font-medium text-foreground sm:w-32">
                {unit === "year" ? start.toFormat("yyyy") : (
                    <>
                        <span className="sm:hidden">{start.toFormat("LLL yyyy")}</span>
                        <span className="hidden sm:inline">{start.toFormat("LLLL yyyy")}</span>
                    </>
                )}
            </span>
            <button type="button" className={step} aria-label={`Next ${unit}`} disabled={isCurrent} onClick={() => onChange(start.plus({ [unit]: 1 }))}>
                <ChevronRight className="h-5 w-5" />
            </button>
        </div>
    );
}

function ExpenseLink({ event, search, showCategory }: { event: EventInterface; search: string; showCategory?: boolean }) {
    const categoryColor = useCategoryColor();
    return (
        <Link to={`/events/${event.id}${search}`} className="flex items-center gap-3 py-2 text-sm no-underline hover:bg-gray-50">
            {showCategory && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(event.category) }} aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate text-foreground">
                {event.name}
                {showCategory && <span className="ml-2 text-muted-foreground">{event.category}</span>}
            </span>
            <span className="shrink-0 text-muted-foreground">{DateFormatter.format(event.date * 1000)}</span>
            <Money amount={event.amount} className="w-20 shrink-0 text-right text-foreground" />
        </Link>
    );
}

function CategoryRow({ category, max, color, note, search }: { category: CategoryTotal; max: number; color: string; note?: string; search: string }) {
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
                    {category.events.map(event => <li key={event.id}><ExpenseLink event={event} search={search} /></li>)}
                </ul>
            )}
        </li>
    );
}

export default function SpendingPage() {
    const [unit, start, setPeriod] = usePeriod();
    const [searchParams] = useSearchParams();
    const end = start.endOf(unit);
    const { data: events = [], isPending } = useEvents(start.toUnixInteger(), end.toUnixInteger());
    const { data: breakdown = {} } = useMonthlyBreakdown();
    const { data: allCategories = [] } = useCategories();
    const { lineItems } = useLineItems();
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

    const unfiled = lineItems.filter(lineItem => DateTime.fromSeconds(lineItem.date, { zone: "utc" }).hasSame(start, unit)).length;

    const { categories, total, income, cashFlow, averageMonth, spendingEvents } = useMemo(() => {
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
        // An average month from the breakdown's months before this period; it fills months with no spending as zero
        const monthsBefore = [...new Set(Object.values(breakdown).flat().map(entry => entry.date))]
            .filter(date => DateTime.fromFormat(date, "M-yyyy", { zone: "utc" }) < start);
        const spentBefore = spendingCategories.reduce((sum, name) => sum + (breakdown[name] ?? [])
            .filter(entry => monthsBefore.includes(entry.date)).reduce((categorySum, entry) => categorySum + entry.amount, 0), 0);
        return {
            categories: [...byName.values()].sort((a, b) => b.total - a.total),
            total: counted.reduce((sum, event) => sum + event.amount, 0),
            income: tagged.filter(event => event.category === "Income").reduce((sum, event) => sum + event.amount, 0),
            // Everything in and out, so negative means more came in than went out
            cashFlow: tagged.reduce((sum, event) => sum + event.amount, 0),
            averageMonth: monthsBefore.length ? spentBefore / monthsBefore.length : undefined,
            spendingEvents: [...counted].sort((a, b) => b.date - a.date),
        };
    }, [events, breakdown, start, tag, spendingCategories]);

    const max = Math.max(...categories.map(category => category.total), 0);
    // Months in the period so far, to compare a year (or part of one) with an average month
    const monthsElapsed = unit === "month" ? 1 : Math.ceil(DateTime.min(end, DateTime.utc()).diff(start, "months").months) || 1;
    // A period still in progress, or with transactions left to file, would always look cheaper than average
    const isComplete = !isCurrent && unfiled === 0;
    const diff = averageMonth === undefined || !isComplete || unit === "year" ? undefined : total - averageMonth;
    const linkSearch = `?${searchParams.toString() || `month=${start.toFormat("yyyy-MM")}`}`;

    return (
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 md:px-8 md:py-10">
            <div className="flex flex-wrap items-center gap-3">
                <h1 className="mr-auto text-xl font-semibold text-foreground">Spending</h1>
                <Segmented label="Period" value={unit} options={[["month", "Month"], ["year", "Year"]]} onChange={nextUnit => setPeriod(nextUnit, start.startOf(nextUnit))} />
                <PeriodStepper unit={unit} start={start} onChange={nextStart => setPeriod(unit, nextStart)} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                    <SlidersHorizontal className="h-4 w-4" /> {filterCount ? `Filters (${filterCount})` : "Filters"}
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-pressed={!rentIncluded} onClick={() => setChosenCategories(rentIncluded ? spendingCategories.filter(name => name !== "Rent") : [...spendingCategories, "Rent"])}>
                    {rentIncluded ? "Exclude rent" : "Include rent"}
                </Button>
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
                </div>
            )}

            {unfiled > 0 && (
                <Link to="/inbox" className="flex items-center gap-3 rounded-lg bg-[#F4F6FA] px-4 py-3 text-sm text-foreground no-underline hover:bg-[#EDF0F6]">
                    <Inbox className="h-4 w-4 shrink-0 text-primary" />
                    <span className="flex-1">
                        <strong className="font-semibold">{unfiled} to file</strong> from {periodName}<span className="hidden sm:inline">, so these totals are incomplete</span>
                    </span>
                    <span className="shrink-0 font-medium text-primary">File them →</span>
                </Link>
            )}

            <section aria-label="Summary">
                <p className="text-sm text-muted-foreground">Spent in {periodName}{isCurrent ? " so far" : ""}</p>
                <div className="mt-1 text-5xl font-semibold tracking-tight text-foreground">
                    {isPending ? <Spinner size="md" /> : <Money amount={total} />}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                    {unit === "year" && <span>{CurrencyFormatter.format(total / monthsElapsed)} a month</span>}
                    {averageMonth !== undefined && diff === undefined && (
                        <span>An average month is {CurrencyFormatter.format(averageMonth)}</span>
                    )}
                    {diff !== undefined && (
                        <span>
                            <span className={diff > 0 ? "font-medium text-amber-700" : "font-medium text-emerald-700"}>
                                {CurrencyFormatter.format(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                            </span>{" "}
                            than an average month ({CurrencyFormatter.format(averageMonth ?? 0)})
                        </span>
                    )}
                    {income < 0 && <span>Money in <Money amount={income} className="font-medium" /></span>}
                    {events.length > 0 && <span>Cash flow <Money amount={cashFlow} className="font-medium" /></span>}
                </div>
            </section>

            {unit === "year" && <YearCharts breakdown={breakdown} categories={spendingCategories} year={start.toFormat("yyyy")} events={events} />}

            <section aria-label="Expenses" className="overflow-hidden rounded-xl border bg-white">
                <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
                    <h2 className="font-semibold text-foreground">Expenses</h2>
                    <Segmented label="Group expenses" value={listMode} options={[["category", "By category"], ["date", "By date"]]} onChange={mode => setListMode(mode)} />
                </div>
                {spendingEvents.length === 0 && !isPending ? (
                    <p className="px-5 py-10 text-center text-muted-foreground">Nothing filed for {periodName}{filterCount ? " that matches the filters" : " yet"}.</p>
                ) : listMode === "category" ? (
                    <ul>
                        {categories.map(category => (
                            <CategoryRow
                                key={category.name}
                                category={category}
                                max={max}
                                color={categoryColor(category.name)}
                                note={unit === "year" ? `${CurrencyFormatter.format(category.total / monthsElapsed)} a month` : undefined}
                                search={linkSearch}
                            />
                        ))}
                    </ul>
                ) : (
                    <ul className="px-5 py-2">
                        {spendingEvents.map(event => <li key={event.id}><ExpenseLink event={event} search={linkSearch} showCategory /></li>)}
                    </ul>
                )}
            </section>
        </div>
    );
}
