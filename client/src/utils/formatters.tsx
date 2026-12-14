export const CurrencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
});

export const DateFormatter = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
});

/** Items grouped under their day's label, keeping their order. */
export function groupByDay<T extends { date: number }>(items: T[], dayFormatter: Intl.DateTimeFormat): [string, T[]][] {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const day = dayFormatter.format(item.date * 1000);
        const group = groups.get(day);
        if (group) group.push(item);
        else groups.set(day, [item]);
    }
    return [...groups];
}
