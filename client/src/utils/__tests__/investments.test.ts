import type { InvestmentHistory } from "@/hooks/useApi";
import { holdings, performance, possibleDuplicates } from "../investments";

type Entry = InvestmentHistory["activity"][number];
const entry = (date: string, kind: Entry["kind"], amount_minor: number): Entry => ({
    date, kind, amount_minor, description: "", symbol: "", price: null, cost_basis: null, quantity: null, source: "Stripe",
});
const history: InvestmentHistory = {
    imported: 0, prices: {}, pricing_enabled: true,
    balances: [{ date: "2025-01-01", value: 10000 }, { date: "2026-01-01", value: 12000 }],
    activity: [
        entry("2026-01-01", "Withdrawal", -1000),
        entry("2025-11-03", "Dividend", 500),
        entry("2025-11-03", "Reinvestment", -500),
        entry("2025-06-01", "Buy", -2000),
        entry("2025-06-01", "Deposit", 2000),
        entry("2025-01-01", "Deposit", 10000),
        entry("2024-01-01", "Other", 50000),
    ],
};

test("the opening day is already included and reinvested dividends count once", () => {
    const result = performance(history, "2024-01-01", "2026-01-01")!;
    expect(result).toMatchObject({ net: 1000, gain: 1000, dividends: 500, unknown: 0, missing: 364 });
    expect(result.points.map(p => p.capital)).toEqual([10000, 11000]);
    expect(10000 * (1 + result.rate!) + 2000 * (1 + result.rate!) ** (214 / 365)).toBeCloseTo(13000);
});

test("a single observation cannot establish a return", () => {
    expect(performance(history, "2025-01-02", "2026-01-01")).toBeNull();
});

test("a short range with unclassified activity has no annualized return", () => {
    const short = { ...history, balances: [history.balances[0], { date: "2025-02-01", value: 12000 }],
        activity: [entry("2025-01-05", "Other", 2000)] };
    expect(performance(short, "2025-01-01", "2025-02-01")).toMatchObject({ unknown: 1, rate: null });
});

const market = {
    ...history,
    prices: { VOO: [
        { date: "2025-01-02", close: 100, split_factor: 1 },
        { date: "2025-01-03", close: 50, split_factor: 2 },
        { date: "2025-01-06", close: 60, split_factor: 1 },
    ] },
    activity: [
        { ...entry("2025-01-06", "Sell", 6000), symbol: "VOO", quantity: "-1" },
        { ...entry("2025-01-03", "Buy", -5000), symbol: "VOO", quantity: "1" },
        { ...entry("2025-01-02", "Buy", -20000), symbol: "VOO" },
        { ...entry("2025-01-02", "Core transfer", 20000), symbol: "SPAXX" },
        { ...entry("2025-01-01", "Reinvestment", -500), symbol: "SPAXX" },
        { ...entry("2025-01-01", "Dividend", 500), symbol: "SPAXX" },
        entry("2025-01-01", "Deposit", 25000),
    ],
};

test("splits apply before same-day fills, future trades are excluded and core cash counts once", () => {
    expect(holdings(market, "2025-01-02")).toMatchObject({ cash: 5500, total: 25500,
        positions: [{ symbol: "VOO", shares: 2, value: 20000, estimated: true }] });
    expect(holdings(market, "2025-01-03").positions[0].shares).toBe(5);
    expect(holdings(market, "2025-01-06")).toMatchObject({ cash: 6500, total: 30500,
        positions: [{ shares: 4, value: 24000 }] });
});

test("exact shares override estimates and missing or stale quotes cannot create a false comparison", () => {
    const trade = { ...market.activity[2], quantity: "2.25" };
    const exact = { ...market, activity: [trade] };
    expect(holdings(exact, "2025-01-02").positions[0]).toMatchObject({ estimated: false, value: 22500 });
    expect(holdings(exact, "2025-01-12").total).toBeNull();
    expect(holdings({ ...market, prices: {} }, "2025-01-06").total).toBeNull();
    expect(holdings({ ...market, activity: [market.activity[0]] }, "2025-01-06").total).toBeNull();
});

test("only unmatched transfers across different sources are flagged for posting delays", () => {
    const deposit = entry("2025-01-02", "Deposit", 10000);
    const later = entry("2025-01-04", "Deposit", 10000);
    expect(possibleDuplicates([deposit, later])).toBe(false);
    expect(possibleDuplicates([deposit, { ...later, source: "Fidelity" }])).toBe(true);
});
