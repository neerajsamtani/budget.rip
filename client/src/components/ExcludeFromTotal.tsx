import React, { type Dispatch, type SetStateAction } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import type { LineItemInterface } from "@/hooks/useApi";
import { transactionText } from "@/utils/stringHelpers";

interface Props {
    item: LineItemInterface;
    excluded: string[];
    setExcluded: Dispatch<SetStateAction<string[]>>;
}

export function ExcludeFromTotal({ item, excluded, setExcluded }: Props) {
    return (
        <label className="mt-1 flex w-fit cursor-pointer items-center gap-2 py-1 text-xs text-muted-foreground">
            <Checkbox
                aria-label={`Exclude from total for ${transactionText(item).title}`}
                checked={excluded.includes(item.id)}
                onCheckedChange={checked => setExcluded(ids => checked ? [...ids, item.id] : ids.filter(id => id !== item.id))}
            />
            Exclude from total
        </label>
    );
}
