import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Search, SlidersHorizontal } from "lucide-react";
import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useLineItemPages } from "../hooks/useApi";
import { groupByDay } from "../utils/formatters";
import { filterTransactions, transactionText } from "../utils/stringHelpers";
import { Money } from "./Money";
import PaymentMethodFilter from "./PaymentMethodFilter";

const DayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Every transaction from every account, filed or not, to look things up rather than to work through. */
export default function TransactionsLedger() {
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const returnTo = `${location.pathname}${location.search}`;
    const scrollKey = `transactionsLedgerScrollY:${location.key}`;
    const search = searchParams.get("q") ?? "";
    const paymentMethod = searchParams.get("payment_method") ?? "All";
    const startDate = searchParams.get("start_date") ?? "";
    const endDate = searchParams.get("end_date") ?? "";
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filterCount = [paymentMethod !== "All", !!startDate, !!endDate].filter(Boolean).length;
    // Search once typing pauses, rather than asking the server on every keystroke
    const [submittedSearch, setSubmittedSearch] = useState(search.trim());
    useEffect(() => {
        const timeout = setTimeout(() => setSubmittedSearch(search.trim()), 300);
        return () => clearTimeout(timeout);
    }, [search]);

    const setFilter = (name: string, value: string, defaultValue = "") => {
        const next = new URLSearchParams(searchParams);
        if (!value || value === defaultValue) next.delete(name);
        else next.set(name, value);
        setSearchParams(next, { replace: true });
    };

    const { data, isLoading, isPlaceholderData, error, hasNextPage, fetchNextPage, isFetchingNextPage } =
        useLineItemPages({ paymentMethod, search: submittedSearch, startDate, endDate });
    const searching = submittedSearch !== search.trim() || isPlaceholderData;
    const visibleItems = useMemo(() => {
        const rows = data?.pages.flat() ?? [];
        return searching ? filterTransactions(rows, { search, paymentMethod, startDate, endDate }) : rows;
    }, [data, searching, search, paymentMethod, startDate, endDate]);
    const days = useMemo(() => groupByDay(visibleItems, DayFormatter), [visibleItems]);

    useLayoutEffect(() => {
        if (isLoading) return;
        const savedPosition = window.sessionStorage.getItem(scrollKey);
        if (savedPosition === null) return;
        window.sessionStorage.removeItem(scrollKey);
        const scrollY = Number(savedPosition);
        if (Number.isFinite(scrollY)) window.scrollTo(0, scrollY);
    }, [isLoading, scrollKey]);

    return (
        <div className="space-y-4">
            <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input type="search" aria-label="Search" placeholder="Search name or amount" value={search} onChange={event => setFilter("q", event.target.value)} className="h-10 pl-9 text-base" />
                </div>
                <Button type="button" variant="outline" size="sm" className="h-10" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                    <SlidersHorizontal className="h-4 w-4" /> {filterCount ? `Filters (${filterCount})` : "Filters"}
                </Button>
            </div>
            {filtersOpen && (
                <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3 sm:items-end">
                    <PaymentMethodFilter paymentMethod={paymentMethod} setPaymentMethod={value => setFilter("payment_method", value, "All")} />
                    <div className="space-y-1">
                        <Label htmlFor="ledger-start">From</Label>
                        <Input id="ledger-start" type="date" value={startDate} onChange={event => setFilter("start_date", event.target.value)} className="h-10 text-base" />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="ledger-end">To</Label>
                        <Input id="ledger-end" type="date" value={endDate} onChange={event => setFilter("end_date", event.target.value)} className="h-10 text-base" />
                    </div>
                </div>
            )}

            <div className="overflow-hidden rounded-xl border bg-white">
                {isLoading ? (
                    <div className="flex justify-center py-10"><Spinner size="md" /></div>
                ) : error ? (
                    <p role="alert" className="px-5 py-10 text-center text-destructive">Transactions couldn't be loaded.</p>
                ) : days.length === 0 ? (
                    <p className="px-5 py-10 text-center text-muted-foreground" role="status">{searching ? "Searching…" : "No transactions match"}</p>
                ) : days.map(([day, lineItems]) => (
                    <section key={day} aria-label={day}>
                        <h2 className="border-b bg-gray-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{day}</h2>
                        <ul className="divide-y">
                            {lineItems.map(lineItem => {
                                const { title, detail } = transactionText(lineItem);
                                return (
                                    <li key={lineItem.id}>
                                        <Link
                                            to={`/line_items/${lineItem.id}?returnTo=${encodeURIComponent(returnTo)}`}
                                            onClick={() => window.sessionStorage.setItem(scrollKey, String(window.scrollY))}
                                            className="flex items-center gap-3 px-5 py-2.5 no-underline hover:bg-gray-50"
                                        >
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-foreground">{title}</span>
                                                <span className="block truncate text-sm text-muted-foreground">
                                                    {!lineItem.event_id && <span className="font-medium text-amber-800">Unfiled · </span>}
                                                    {lineItem.payment_method}{detail ? ` · ${detail}` : ""}
                                                </span>
                                            </span>
                                            <Money amount={lineItem.amount} className="w-24 shrink-0 text-right text-foreground" />
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>
            {!searching && hasNextPage && (
                <div className="flex justify-center">
                    <Button type="button" variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                        {isFetchingNextPage ? <Spinner size="sm" /> : "Show more"}
                    </Button>
                </div>
            )}
        </div>
    );
}
