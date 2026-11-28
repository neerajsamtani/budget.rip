import { useCategories } from "@/hooks/useApi";
import { useCallback } from "react";
import { chartColorSequence } from "./chart-colors";

/** One color per category, assigned by alphabetical position so it stays the same on every screen and chart. */
export function useCategoryColor() {
    const { data: categories } = useCategories();
    return useCallback((name: string | null | undefined) => {
        const names = (categories ?? []).map(category => category.name).sort();
        const index = name ? names.indexOf(name) : -1;
        return index === -1 ? "#9CA3AF" : chartColorSequence[index % chartColorSequence.length];
    }, [categories]);
}
