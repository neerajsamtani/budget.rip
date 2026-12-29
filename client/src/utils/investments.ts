import type { InvestmentHistory } from "@/hooks/useApi";

type Balance = InvestmentHistory["balances"][number];
type Activity = InvestmentHistory["activity"][number];
export const external = (row: Activity) => row.kind === "Deposit" || row.kind === "Withdrawal";

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000;

// Solve for the annual rate that compounds the opening balance and each dated flow
// to the closing value. Skip short periods and ambiguous cash flows.
function xirr(first: Balance, last: Balance, flows: Activity[]) {
    if (days(first.date, last.date) < 365 || first.value < 0 || last.value <= 0) return null;
    const cash = [first, ...flows.map(row => ({ date: row.date, value: row.amount_minor }))];
    let invested = 0;
    const terms = cash.map(({ date, value }) => ({ years: days(date, last.date) / 365, value }));
    if (terms.some(({ value }) => (invested += value) < 0) || !invested) return null;
    const difference = (rate: number) => terms.reduce((sum, t) => sum + t.value * (1 + rate) ** t.years, -last.value);
    let low = -0.999999;
    let high = 100;
    if (difference(low) >= 0 || difference(high) <= 0) return null;
    for (let i = 0; i < 70; i++) {
        const mid = (low + high) / 2;
        if (difference(mid) > 0) high = mid;
        else low = mid;
    }
    return (low + high) / 2;
}

export function performance(history: InvestmentHistory, start: string, end: string) {
    const balances = history.balances.filter(b => b.date >= start && b.date <= end);
    const first = balances[0];
    const last = balances[balances.length - 1];
    if (!first || first === last) return null;
    // Both endpoints are end-of-day balances. Opening-day activity is already included.
    const rows = history.activity.filter(a => a.date > first.date && a.date <= last.date);
    const flows = rows.filter(external).reverse();
    let capital = first.value;
    let next = 0;
    const points = balances.map(b => {
        while (next < flows.length && flows[next].date <= b.date) capital += flows[next++].amount_minor;
        return { ...b, timestamp: Date.parse(b.date), capital };
    });
    return {
        first, last, points, flows, net: capital - first.value, gain: last.value - capital,
        dividends: rows.reduce((n, a) => n + (a.kind === "Dividend" ? a.amount_minor : 0), 0),
        unknown: rows.filter(a => a.kind === "Other").length,
        missing: days(first.date, last.date) + 1 - balances.length,
        rate: xirr(first, last, flows),
    };
}

type Quote = InvestmentHistory["prices"][string][number];

// Walk forward so an ex-date split affects shares already held, never a same-day buy.
function position(symbol: string, trades: Activity[], quotes: Quote[], end: string) {
    let shares = 0;
    let index = 0;
    let latest: Quote | undefined;
    let estimated = false;
    let incomplete = false;
    function advance(day: string): Quote | undefined {
        while (index < quotes.length && quotes[index].date <= day) {
            latest = quotes[index++];
            shares *= latest.split_factor;
        }
        return latest;
    }
    for (const trade of trades) {
        const quote = advance(trade.date);
        let quantity = Math.abs(Number(trade.quantity));
        if (!quantity) {
            const execution = Number(trade.price);
            const close = quote && days(quote.date, trade.date) <= 4 ? quote.close : null;
            const price = execution || close;
            if (!price || !trade.amount_minor) {
                incomplete = true;
                continue;
            }
            quantity = Math.abs(trade.amount_minor) / 100 / price;
            estimated = true;
        }
        shares += trade.kind === "Sell" ? -quantity : quantity;
        if (shares < -0.000001) incomplete = true;
    }
    const quote = advance(end);
    const stale = !!quote && days(quote.date, end) > 4;
    const value = !incomplete && quote && !stale ? Math.round(shares * quote.close * 100) : null;
    return { symbol, shares: incomplete ? null : shares, quote, value, estimated, stale };
}

export function holdings(history: InvestmentHistory, end: string) {
    // Always include trades before the selected range. Cash and SPAXX form a single pool.
    const trades = new Map<string, Activity[]>();
    let cash = 0;
    let unknown = 0;
    for (const row of [...history.activity].reverse()) {
        if (row.date > end || row.kind === "Core transfer") continue;
        if (row.kind === "Other") { unknown++; continue; }
        if (row.kind === "Buy" || row.kind === "Sell" || row.kind === "Reinvestment") {
            if (row.symbol === "SPAXX") continue;
            if (!row.symbol) { unknown++; continue; }
            if (!trades.has(row.symbol)) trades.set(row.symbol, []);
            trades.get(row.symbol)!.push(row);
        }
        cash += row.amount_minor;
    }
    const positions = Array.from(trades, ([symbol, rows]) => position(symbol, rows, history.prices[symbol] ?? [], end))
        .filter(p => p.shares === null || Math.abs(p.shares) >= 0.000001)
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    const total = unknown || positions.some(p => p.value === null) ? null :
        positions.reduce((sum, p) => sum + p.value!, cash);
    return { positions, cash, total, unknown };
}

export function possibleDuplicates(flows: Activity[]) {
    // The exact matches have already been paired server-side. Flag different posting dates for review.
    return flows.some((a, i) => a.source !== "Both" && flows.slice(i + 1).some(b =>
        b.source !== "Both" && a.source !== b.source && a.amount_minor === b.amount_minor &&
        Math.abs(days(a.date, b.date)) <= 3));
}
