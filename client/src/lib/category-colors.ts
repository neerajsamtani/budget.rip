import { useCategories } from "@/hooks/useApi";
import { useCallback, useMemo } from "react";
import { chartColorSequence } from "./chart-colors";

/** One color per category, assigned by alphabetical position so it stays the same on every screen and chart. */
export function useCategoryColor() {
    const { data: categories } = useCategories();
    const colors = useMemo(() => new Map((categories ?? []).map(category => category.name).sort()
        .map((name, index) => [name, chartColorSequence[index % chartColorSequence.length]])), [categories]);
    return useCallback((name: string | null | undefined) => (name && colors.get(name)) || "#9CA3AF", [colors]);
}
