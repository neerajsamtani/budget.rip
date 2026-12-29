import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InvestmentHistory, useConnectedAccounts, useFidelityImport, useInvestments } from "@/hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "@/utils/formatters";
import { external, holdings, performance, possibleDuplicates } from "@/utils/investments";
import { showErrorToast, showSuccessToast } from "@/utils/toast-helpers";
import React, { useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

const money = (cents: number) => CurrencyFormatter.format(cents / 100);
const date = (day: string | number) => DateFormatter.format(new Date(day));
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

export default function Investments() {
    const accounts = useConnectedAccounts();
    const [selected, setSelected] = useState("");
    const available = accounts.data?.flatMap(group => group.stripe ?? []).filter(a =>
        a.status === "active" && /fidelity/i.test(a.institution_name)) ?? [];
    const account = available.find(a => a.id === selected) ?? available.find(a => a.display_name === "Individual") ?? available[0];
    if (accounts.isLoading) return <p>Loading accounts…</p>;
    if (accounts.isError) return <Button onClick={() => accounts.refetch()}>Retry accounts</Button>;
    if (!account) return <p>Connect a Fidelity account in Accounts to track investments.</p>;
    return <section className="space-y-5 text-sm">
        <select aria-label="Investment account" className="max-w-full rounded-md border bg-background p-2 font-medium"
            value={account.id} onChange={e => setSelected(e.target.value)}>
            {available.map(a => <option key={a.id} value={a.id}>{a.institution_name} · {a.display_name} · {a.last4}</option>)}
        </select>
        <Portfolio key={account.id} id={account.id} />
    </section>;
}

function Portfolio({ id }: { id: string }) {
    const query = useInvestments(id);
    const upload = useFidelityImport(id);
    const save = (file: File | null) => upload.mutate(file, {
        onSuccess: message => showSuccessToast(message),
        onError: error => showErrorToast(error, "Could not update Fidelity history"),
    });
    if (query.isLoading) return <p>Loading investments…</p>;
    if (!query.data || query.isError) return <p>USD investment history unavailable. <Button onClick={() => query.refetch()}>Retry</Button></p>;
    const history = query.data;
    return <>
        <details className="rounded-lg border px-4 py-3">
            <summary className="cursor-pointer font-medium">Import Fidelity history · {history.imported} saved rows</summary>
            <p className="my-3 text-muted-foreground">Choose an Activity &amp; Orders CSV for this account only (USD, up to 5 MB).
                Imports add trade details without changing Spending. Matching dates, types, amounts and symbols count once.
                Check for transfers posted on different dates.</p>
            <div className="flex flex-wrap gap-2">
                <Input className="max-w-sm" type="file" accept=".csv" aria-label="Fidelity history CSV" disabled={upload.isPending}
                    onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) save(file);
                        e.target.value = "";
                    }} />
                {history.imported > 0 && <Button variant="outline" disabled={upload.isPending} onClick={() => {
                    if (window.confirm("Remove all CSV imports for this account? Stripe history will remain.")) save(null);
                }}>Remove imports</Button>}
            </div>
        </details>
        <Summary history={history} />
    </>;
}

function Summary({ history }: { history: InvestmentHistory }) {
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [filter, setFilter] = useState("All activity");
    const [limit, setLimit] = useState(25);
    const earliest = history.balances[0]?.date;
    const latest = history.balances[history.balances.length - 1]?.date;
    const stats = performance(history, start || earliest, end || latest);
    const rows = history.activity.filter(a => filter === "All activity" ||
        (stats && a.date > stats.first.date && a.date <= stats.last.date &&
            (filter === "Period" || (filter === "Cash flows" ? external(a) : a.kind === "Other"))));
    return <>
        <div className="grid grid-cols-2 items-end gap-3 sm:flex">
            <label className="min-w-0">Opening date<Input className="px-2 sm:px-4" type="date" min={earliest} max={end || latest} value={start || earliest || ""}
                onChange={e => { setStart(e.target.value); }} /></label>
            <label className="min-w-0">Closing date<Input className="px-2 sm:px-4" type="date" min={start || earliest} max={latest} value={end || latest || ""}
                onChange={e => { setEnd(e.target.value); }} /></label>
            <Button variant="ghost" onClick={() => { setStart(""); setEnd(""); }}>Full range</Button>
        </div>
        {!stats ? <p>Choose a range with at least two daily Stripe balances. CSV activity alone cannot establish portfolio value.</p> :
            <div className="space-y-4 rounded-xl border p-4 md:p-6">
                <div className="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:justify-between">
                    <Metric label={`Value · ${date(stats.last.date)}`} value={money(stats.last.value)} />
                    <Metric label={`Opening · ${date(stats.first.date)}`} value={money(stats.first.value)} />
                    <Metric label="Net deposits" value={money(stats.net)} />
                    <Metric label="Recorded dividends" value={money(stats.dividends)} />
                </div>
                <ChartContainer className="h-64 w-full aspect-auto" config={{ value: { label: "Value" }, capital: { label: "Opening + net deposits" } }}>
                    <LineChart data={stats.points} accessibilityLayer margin={{ top: 12, right: 12 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis dataKey="timestamp" type="number" scale="time" domain={["dataMin", "dataMax"]}
                            tickFormatter={day => date(day).split(",")[0]} minTickGap={32} />
                        <YAxis width={58} tickFormatter={value => compact.format(value / 100)} domain={["auto", "auto"]} />
                        <ChartTooltip labelFormatter={day => date(Number(day))} formatter={value => money(Number(value))} />
                        <Line dataKey="value" name="Portfolio value" stroke="#3D5A96" strokeWidth={2} dot={false} isAnimationActive={false} />
                        <Line dataKey="capital" name="Opening + net deposits" type="stepAfter" stroke="#059669" strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />
                    </LineChart>
                </ChartContainer>
                <div className="flex flex-wrap gap-x-5 text-xs font-medium">
                    <span className="text-[#3D5A96]">━ Portfolio value</span>
                    <span className="text-emerald-700">┄ Opening + net deposits</span>
                </div>
                <p className="text-muted-foreground">Stripe balances may be estimated. The opening balance includes that day’s activity.
                    {stats.missing > 0 && ` Missing balances on ${stats.missing} days. The chart connects available observations.`}
                    {" "}Only external transfers count toward net deposits.</p>
                <div className="flex flex-wrap gap-8 border-t pt-4">
                    <Metric label="Estimated gain / loss" value={money(stats.gain)} />
                    <Metric label="Annualized return (XIRR)" value={stats.rate === null ? "Unavailable" : `${(stats.rate * 100).toFixed(2)}%`} />
                    {stats.rate === null && <p className="text-muted-foreground">XIRR needs at least a year and a supported cash-flow pattern.</p>}
                </div>
                <div className="space-y-1 text-amber-800" role="status">
                    {stats.unknown > 0 && <p>{stats.unknown} unclassified entries excluded from cash flows. Returns may be inaccurate.</p>}
                    {possibleDuplicates(stats.flows) && <p>Transfers with matching amounts posted on different dates. Check for duplicates in Cash flows.</p>}
                    {!history.activity.some(a => a.date <= stats.first.date) && stats.first.value !== 0 &&
                        <p>Activity starts after the opening balance. Missing deposits or withdrawals can distort returns.</p>}
                    {!history.activity.some(a => a.date > stats.first.date && a.date <= stats.last.date) &&
                        <p>No activity recorded during this period. Check Fidelity for missing transfers.</p>}
                </div>
            </div>}
        {latest && <Holdings history={history} end={stats?.last.date ?? (end || latest)} />}
        <div className="flex items-center justify-between">
            <h2 className="font-semibold">Activity · {rows.length}</h2>
            <select aria-label="Filter activity" className="rounded-md border bg-background p-2" value={filter}
                onChange={e => { setFilter(e.target.value); setLimit(25); }}>
                {["All activity", "Period", "Cash flows", "Unclassified"].map(name => <option key={name}>{name}</option>)}
            </select>
        </div>
        <div className="divide-y rounded-xl border md:hidden">
            {rows.slice(0, limit).map((a, i) => <div key={i} className="p-3">
                <div className="flex justify-between gap-2 font-medium">
                    <span>{a.kind} {a.symbol}</span><span className="tabular-nums">{money(a.amount_minor)}</span>
                </div>
                <p className="text-xs text-muted-foreground">{date(a.date)} · {a.source}
                    {a.quantity && ` · ${a.quantity} shares`}{a.price && ` at $${a.price}`}</p>
                {a.cost_basis && <p className="text-xs">Cost basis ${a.cost_basis}</p>}
                {a.kind === "Other" && <p className="break-words text-xs">{a.description}</p>}
            </div>)}
        </div>
        <div className="hidden md:block"><Table>
            <TableHeader><TableRow>{["Date", "Activity", "Symbol", "Shares", "Price", "Cash change", "Source"].map(name =>
                <TableHead key={name}>{name}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{rows.slice(0, limit).map((a, i) => <TableRow key={i}>
                <TableCell>{date(a.date)}</TableCell><TableCell>{a.kind}
                    {a.kind === "Other" && <div className="max-w-xs whitespace-normal text-xs">{a.description}</div>}</TableCell>
                <TableCell>{a.symbol || "—"}</TableCell><TableCell>{a.quantity ?? "—"}</TableCell>
                <TableCell>{a.price ? `$${a.price}` : "—"}{a.cost_basis && <div className="text-xs">Basis ${a.cost_basis}</div>}</TableCell><TableCell>{money(a.amount_minor)}</TableCell><TableCell>{a.source}</TableCell>
            </TableRow>)}</TableBody>
        </Table></div>
        {!rows.length && <p className="text-muted-foreground">No activity for this selection.</p>}
        {rows.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 50)}>Show more</Button>}
    </>;
}

function Metric({ label, value }: { label: string; value: string }) {
    return <div><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold tabular-nums">{value}</p></div>;
}

const shareCount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });

function Holdings({ history, end }: { history: InvestmentHistory; end: string }) {
    const { positions, cash, total, unknown } = holdings(history, end);
    const reported = history.balances.find(b => b.date === end)?.value;
    const difference = total != null && reported != null ? reported - total : null;
    return <section aria-label="Holdings" className="space-y-3 rounded-xl border p-4 md:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Holdings from recorded activity</h2>
            <span className="text-muted-foreground">{date(end)}</span>
        </div>
        <p className="text-muted-foreground">Includes trades before the opening date. Positions and cash already held before the first recorded transaction are missing.</p>
        {!history.pricing_enabled && <p className="text-amber-800">Live price updates are off. Configure TIINGO_API_KEY on the server and sync accounts to load daily closes.</p>}
        <div className="divide-y">
            {positions.map(p => <div key={p.symbol} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                    <strong>{p.symbol}</strong>
                    <p className="text-xs text-muted-foreground">{p.shares === null ? "Incomplete trade history" :
                        `${shareCount.format(p.shares)} shares${p.estimated ? " · Estimated" : " · Imported"}`}</p>
                </div>
                <div className="text-right">
                    <strong className="tabular-nums">{p.value == null ? "Unavailable" : money(p.value)}</strong>
                    <p className="text-xs text-muted-foreground">{p.quote ?
                        `${p.stale ? "Stale · " : ""}${CurrencyFormatter.format(p.quote.close)} close · ${date(p.quote.date)}` : "No cached close"}</p>
                </div>
            </div>)}
            <div className="flex justify-between gap-2 py-3"><span>Cash &amp; SPAXX change</span><span>{money(cash)}</span></div>
        </div>
        {positions.some(p => p.estimated) && <p className="text-muted-foreground">Missing quantities use the execution price or latest close within four days of the trade. Import Fidelity history for exact fills.</p>}
        {positions.some(p => p.value === null) && <p className="text-amber-800">Some trades or prices are missing. Sync accounts or import more history to compare totals.</p>}
        {unknown > 0 && <p className="text-amber-800">{unknown} entries could not be included in holdings. A full comparison is unavailable.</p>}
        {difference !== null && total !== null && <div className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap gap-6">
                <Metric label="Reconstructed value" value={money(total)} />
                <Metric label="Stripe balance" value={money(reported!)} />
                <Metric label="Unexplained difference" value={money(difference)} />
            </div>
            {difference !== 0 && <p className="text-amber-800">The balance differs from recorded holdings. Check opening positions, missing transfers, estimated shares and price dates.</p>}
        </div>}
    </section>;
}
