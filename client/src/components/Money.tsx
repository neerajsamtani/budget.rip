import React from "react";
import { cn } from "@/lib/utils";
import { CurrencyFormatter } from "@/utils/formatters";

// Amounts are positive for money out. Money in is the exception worth noticing, so only it gets a sign and a color.
export function Money({ amount, className }: { amount: number; className?: string }) {
    return (
        <span className={cn("tabular-nums", className, amount < 0 && "text-emerald-700")}>
            {amount < 0 ? "+" : ""}{CurrencyFormatter.format(Math.abs(amount))}
        </span>
    );
}
