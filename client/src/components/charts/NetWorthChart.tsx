import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useNetWorth } from "@/hooks/useApi";
import { CurrencyFormatter, DateFormatter } from "@/utils/formatters";
import { DateTime } from "luxon";
import React, { useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

const periods = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 };
type Period = keyof typeof periods | "Custom";
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact" });
const formatDate = (day: string) => DateFormatter.format(new Date(day));
const money = (cents: number) => CurrencyFormatter.format(cents / 100);

export default function NetWorthChart() {
    const today = DateTime.utc().startOf("day");
    const end = today.toISODate()!;
    const [period, setPeriod] = useState<Period>("6M");
    const preset = (months: number) => ({ start: today.minus({ months }).toISODate()!, end });
    const [custom, setCustom] = useState(() => preset(6));
    const range = period === "Custom" ? custom : preset(periods[period]);
    const { data, isLoading, isError, refetch } = useNetWorth(range.start, range.end);
    const points = data?.points ?? [];
    const available = points.filter(point => point.total_minor !== null);
    const last = available[available.length - 1];
    const carried = available.filter(point => point.source_date !== point.date).length;
    const isolated = points.some((point, i) => point.total_minor != null &&
        points[i - 1]?.total_minor == null && points[i + 1]?.total_minor == null);

    return (
        <div className="mt-2 space-y-4 text-sm">
            <p className="text-muted-foreground">Latest balances across active Stripe accounts. Stripe may estimate historical balances.</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Segmented<Period> label="Net worth range" value={period}
                    options={[["1M", "1M"], ["3M", "3M"], ["6M", "6M"], ["1Y", "1Y"], ["Custom", "Custom"]]}
                    onChange={next => {
                        if (next === "Custom") setCustom(range);
                        setPeriod(next);
                    }} />
                <span>{formatDate(range.start)} – {formatDate(range.end)}</span>
            </div>
            {period === "Custom" && <DateRange range={custom} today={end} onApply={setCustom} />}
            {isLoading ? <p>Loading balance history…</p> : isError ? (
                <p>Balance history unavailable. <Button variant="link" size="sm" onClick={() => refetch()}>Retry history</Button></p>
            ) : !data?.account_count ? <p>Connect a Stripe account to track net worth.</p> : (
                <>
                    {data.unsupported_currency && <p className="text-amber-700">Days with non-USD balances are excluded.</p>}
                    {last ? (
                        <>
                            <ChartContainer className="h-60 w-full aspect-auto" config={{ total_minor: { label: "Net worth" } }}>
                                <LineChart data={points} margin={{ top: 10, right: 16, bottom: 4 }} accessibilityLayer>
                                    <CartesianGrid vertical={false} />
                                    <XAxis dataKey="date" tickFormatter={day => formatDate(day).split(",")[0]}
                                        tickLine={false} axisLine={false} minTickGap={32} padding={{ left: 6, right: 6 }} />
                                    <YAxis tickFormatter={value => compact.format(value / 100)} width={58}
                                        tickLine={false} axisLine={false} domain={["auto", "auto"]} />
                                    <ChartTooltip labelFormatter={day => formatDate(String(day))}
                                        formatter={(value, _, item) => {
                                            const { date, source_date } = item.payload;
                                            return [money(Number(value)), source_date === date ? "Net worth" : "Carried from " + formatDate(source_date)];
                                        }} />
                                    <Line dataKey="total_minor" stroke="var(--color-primary-dark)" strokeWidth={2}
                                        isAnimationActive={false} dot={isolated || points.length <= 31 ? { r: 2, fill: "var(--color-primary-dark)" } : false} activeDot={{ r: 4 }} />
                                </LineChart>
                            </ChartContainer>
                            <p>Last complete day · {formatDate(last.source_date!)} · <strong>{money(last.total_minor!)}</strong></p>
                        </>
                    ) : <p>No complete daily balances in this range.</p>}
                    <p className="text-muted-foreground">
                        {available.length - carried} of {points.length} {points.length === 1 ? "day" : "days"} with balances for {data.account_count} active Stripe {data.account_count === 1 ? "account" : "accounts"}.
                        {carried > 0 && ` The last complete total was carried forward for ${carried} ${carried === 1 ? "day" : "days"}.`}
                    </p>
                </>
            )}
        </div>
    );
}

type Range = { start: string; end: string };

function DateRange({ range, today, onApply }: { range: Range; today: string; onApply: (range: Range) => void }) {
    const [draft, setDraft] = useState(range);
    const days = (Date.parse(draft.end) - Date.parse(draft.start)) / 86_400_000;
    const invalid = days < 0 || days > 3660;
    return (
        <form onSubmit={event => { event.preventDefault(); if (!invalid) onApply(draft); }}>
            <div className="flex flex-wrap items-end gap-3">
                {(["start", "end"] as const).map(key => (
                    <label key={key} className="min-w-0 flex-1 basis-36 space-y-1">
                        <span>{key === "start" ? "Start date" : "End date"}</span>
                        <Input type="date" required max={today} value={draft[key]}
                            onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
                    </label>
                ))}
                <Button type="submit" disabled={invalid}>Apply</Button>
            </div>
            {invalid && <p role="alert" className="mt-2 text-semantic-error">Choose a start date on or before the end date, up to 10 years apart.</p>}
        </form>
    );
}
