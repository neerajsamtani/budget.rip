import { Button } from "@/components/ui/button";
import { useCategoryColor } from "@/lib/category-colors";
import { Table2 } from "lucide-react";
import React, { useMemo, useState } from "react";
import { MonthlyBreakdownData } from "../../hooks/useApi";
import type { EventInterface } from "@/hooks/useApi";
import { buildChartConfig, filterByCategories, filterByYear } from "./chart-utils";
import CumulativeSpendingChart from "./CumulativeSpendingChart";
import SpendingDrillDown from "./SpendingDrillDown";
import SpendingTable from "./SpendingTable";
import StackedSpendingChart from "./StackedSpendingChart";

interface YearChartsProps {
    breakdown: MonthlyBreakdownData;
    categories: string[];
    year: string;
    // The year's expenses, for opening a month's spending in one category from the table
    events: EventInterface[];
}

/** Month-by-month spending for one year, as a stacked chart or a table, and cumulative spending across years. */
export default function YearCharts({ breakdown, categories, year, events }: YearChartsProps) {
    const [showTable, setShowTable] = useState(false);
    const [drillDown, setDrillDown] = useState<{ category: string; date: string } | null>(null);

    const categoryData = useMemo(() => filterByCategories(breakdown, categories), [breakdown, categories]);
    const yearData = useMemo(() => filterByYear(categoryData, year), [categoryData, year]);
    const categoryColor = useCategoryColor();
    // Each category keeps the color it has in the lists below, rather than one picked by its position in this chart
    const chartConfig = useMemo(
        () => buildChartConfig(Object.keys(yearData).filter(key => Array.isArray(yearData[key])), categoryColor),
        [yearData, categoryColor]
    );
    const colorMap = useMemo(() => Object.fromEntries(Object.entries(chartConfig).map(([name, config]) => [name, config?.color ?? ""])), [chartConfig]);

    return (
        <>
            <section aria-label="Month by month" className="rounded-xl border bg-white p-4 md:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="font-semibold text-foreground">Month by month</h2>
                    <Button type="button" variant="outline" size="sm" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>
                        <Table2 className="size-4" /> {showTable ? "Hide table" : "Show table"}
                    </Button>
                </div>
                <StackedSpendingChart data={yearData} chartConfig={chartConfig} />
                {showTable && <SpendingTable data={yearData} colorMap={colorMap} onCellClick={(category, date) => setDrillDown({ category, date })} />}
            </section>
            <SpendingDrillDown
                open={drillDown !== null}
                category={drillDown?.category ?? ""}
                date={drillDown?.date ?? ""}
                events={events}
                onClose={() => setDrillDown(null)}
            />
            <section aria-label="Year over year" className="rounded-xl border bg-white p-4 md:p-6">
                <h2 className="mb-1 font-semibold text-foreground">Year over year</h2>
                <p className="mb-4 text-sm text-muted-foreground">Cumulative spending through each year. Each line stops at that year's latest month.</p>
                <CumulativeSpendingChart data={categoryData} />
            </section>
        </>
    );
}
