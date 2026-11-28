import { useCategories } from "@/hooks/useApi";
import { chartColorSequence } from "./chart-colors";

/** One color per category, assigned by alphabetical position so it stays the same on every screen. */
export function useCategoryColor() {
    const { data: categories = [] } = useCategories();
    const names = categories.map(category => category.name).sort();
    return (name: string | null | undefined) => {
        const index = name ? names.indexOf(name) : -1;
        return index === -1 ? "#9CA3AF" : chartColorSequence[index % chartColorSequence.length];
    };
}
