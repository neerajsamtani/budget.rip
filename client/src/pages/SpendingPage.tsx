import { Spinner } from "@/components/ui/spinner";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { DateTime } from "luxon";
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NON_SPENDING_CATEGORIES } from "../components/charts/chart-utils";
import { EventInterface } from "../components/Event";
import { Money } from "../components/Money";
import { useLineItems } from "../contexts/LineItemsContext";
import { useEvents, useMonthlyBreakdown } from "../hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "../utils/formatters";

interface CategoryTotal {
    name: string;
    total: number;
    average?: number;
    events: EventInterface[];
}

function MonthStepper({ month, onChange }: { month: DateTime; onChange: (month: DateTime) => void }) {
    const isCurrent = month.hasSame(DateTime.utc(), "month");
    const step = "flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-gray-100 hover:text-foreground disabled:opacity-30";
    return (
        <div className="flex items-center gap-1">
            <button type="button" className={step} aria-label="Previous month" onClick={() => onChange(month.minus({ months: 1 }))}>
                <ChevronLeft className="h-5 w-5" />
            </button>
            <span className="w-24 text-center font-medium text-foreground sm:w-36">
                <span className="sm:hidden">{month.toFormat("LLL yyyy")}</span>
                <span className="hidden sm:inline">{month.toFormat("LLLL yyyy")}</span>
            </span>
            <button type="button" className={step} aria-label="Next month" disabled={isCurrent} onClick={() => onChange(month.plus({ months: 1 }))}>
                <ChevronRight className="h-5 w-5" />
            </button>
        </div>
    );
}

function CategoryRow({ category, max, color }: { category: CategoryTotal; max: number; color: string }) {
    const [open, setOpen] = useState(false);
    const width = max > 0 ? Math.max(0, category.total) / max * 100 : 0;

    return (
        <li className="border-b last:border-b-0">
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full px-5 py-4 text-left hover:bg-gray-50">
                <div className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                    <span className="flex-1 font-medium text-foreground">{category.name}</span>
                    {category.average !== undefined && category.average >= 1 && (
                        <span className="hidden text-sm tabular-nums text-muted-foreground sm:inline">
                            usually {CurrencyFormatter.format(category.average)}
                        </span>
                    )}
                    <Money amount={category.total} className="w-24 text-right font-medium text-foreground" />
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
                </div>
                <div className="ml-5 mr-7 mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full" style={{ width: `${width}%`, background: color }} />
                </div>
            </button>
            {open && (
                <ul className="pb-2">
                    {category.events.map(event => (
                        <li key={event.id}>
                            <Link to={`/events/${event.id}`} className="flex items-center gap-3 py-2 pl-10 pr-12 text-sm no-underline hover:bg-gray-50">
                                <span className="flex-1 truncate text-foreground">{event.name}</span>
                                <span className="text-muted-foreground">{DateFormatter.format(event.date * 1000)}</span>
                                <Money amount={event.amount} className="w-20 text-right text-foreground" />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

export default function SpendingPage() {
    const [month, setMonth] = useState(() => DateTime.utc().startOf("month"));
    const { data: events = [], isPending } = useEvents(month.toUnixInteger(), month.endOf("month").toUnixInteger());
    const { data: breakdown = {} } = useMonthlyBreakdown();
    const { lineItems } = useLineItems();
    const categoryColor = useCategoryColor();
    const isCurrentMonth = month.hasSame(DateTime.utc(), "month");

    const unfiled = lineItems.filter(lineItem => DateTime.fromSeconds(lineItem.date, { zone: "utc" }).hasSame(month, "month")).length;

    const { categories, total, income, averageTotal } = useMemo(() => {
        // Average over earlier months; the breakdown fills months with no spending in a category as zero
        const average = (name: string) => {
            const before = (breakdown[name] ?? []).filter(entry => DateTime.fromFormat(entry.date, "M-yyyy", { zone: "utc" }) < month);
            return before.length ? before.reduce((sum, entry) => sum + entry.amount, 0) / before.length : undefined;
        };
        const byName = new Map<string, CategoryTotal>();
        events.filter(event => !NON_SPENDING_CATEGORIES.includes(event.category)).forEach(event => {
            const entry = byName.get(event.category) ?? { name: event.category, total: 0, average: average(event.category), events: [] };
            entry.total += event.amount;
            entry.events.push(event);
            byName.set(event.category, entry);
        });
        const spendingNames = Object.keys(breakdown).filter(name => !NON_SPENDING_CATEGORIES.includes(name));
        const averages = spendingNames.map(average).filter((value): value is number => value !== undefined);
        return {
            categories: [...byName.values()].sort((a, b) => b.total - a.total),
            total: [...byName.values()].reduce((sum, entry) => sum + entry.total, 0),
            income: events.filter(event => event.category === "Income").reduce((sum, event) => sum + event.amount, 0),
            averageTotal: averages.length ? averages.reduce((sum, value) => sum + value, 0) : undefined,
        };
    }, [events, breakdown, month]);

    const max = Math.max(...categories.map(category => category.total), 0);
    // A month still in progress, or with transactions left to file, would always look cheaper than average
    const isComplete = !isCurrentMonth && unfiled === 0;
    const diff = averageTotal === undefined || !isComplete ? undefined : total - averageTotal;

    return (
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-8 md:py-10">
            <div className="mb-6 flex items-center justify-between gap-3">
                <h1 className="text-xl font-semibold text-foreground">Spending</h1>
                <MonthStepper month={month} onChange={setMonth} />
            </div>

            {unfiled > 0 && (
                <Link to="/inbox" className="mb-6 flex items-center gap-3 rounded-lg bg-[#F4F6FA] px-4 py-3 text-sm text-foreground no-underline hover:bg-[#EDF0F6]">
                    <Inbox className="h-4 w-4 shrink-0 text-primary" />
                    <span className="flex-1">
                        <strong className="font-semibold">{unfiled} to file</strong> from {month.toFormat("LLLL")}<span className="hidden sm:inline">, so these totals are incomplete</span>
                    </span>
                    <span className="shrink-0 font-medium text-primary">File them →</span>
                </Link>
            )}

            <section className="mb-8">
                <p className="text-sm text-muted-foreground">Spent in {month.toFormat("LLLL")}{isCurrentMonth ? " so far" : ""}</p>
                <div className="mt-1 text-5xl font-semibold tracking-tight text-foreground">
                    {isPending ? <Spinner size="md" /> : <Money amount={total} />}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                    {averageTotal !== undefined && diff === undefined && (
                        <span>An average month is {CurrencyFormatter.format(averageTotal)}</span>
                    )}
                    {diff !== undefined && (
                        <span>
                            <span className={diff > 0 ? "font-medium text-amber-700" : "font-medium text-emerald-700"}>
                                {CurrencyFormatter.format(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                            </span>{" "}
                            than an average month ({CurrencyFormatter.format(averageTotal ?? 0)})
                        </span>
                    )}
                    {income < 0 && <span>Money in <Money amount={income} className="font-medium" /></span>}
                </div>
            </section>

            <section aria-label="Spending by category" className="overflow-hidden rounded-xl border bg-white">
                {categories.length === 0 && !isPending ? (
                    <p className="px-5 py-10 text-center text-muted-foreground">Nothing filed for {month.toFormat("LLLL")} yet.</p>
                ) : (
                    <ul>
                        {categories.map(category => (
                            <CategoryRow key={category.name} category={category} max={max} color={categoryColor(category.name)} />
                        ))}
                    </ul>
                )}
            </section>

            <div className="mt-8 flex gap-6 text-sm">
                <Link to="/graphs" className="text-primary">Trends →</Link>
                <Link to={`/events?month=${month.toFormat("LLLL")}&year=${month.year}`} className="text-primary">All expenses →</Link>
                <Link to="/line_items" className="text-primary">All transactions →</Link>
            </div>
        </div>
    );
}
