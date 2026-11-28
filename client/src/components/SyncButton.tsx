import { Spinner } from "@/components/ui/spinner";
import { RefreshCw } from "lucide-react";
import React from "react";
import { useLineItemsDispatch } from "../contexts/LineItemsContext";
import { useRefreshAllData } from "../hooks/useApi";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

export function SyncButton({ compact = false }: { compact?: boolean }) {
    const lineItemsDispatch = useLineItemsDispatch();
    const refreshMutation = useRefreshAllData();
    const sync = () => refreshMutation.mutate(undefined, {
        onSuccess: (data) => {
            showSuccessToast("Everything is up to date", "Synced");
            lineItemsDispatch({ type: "populate_line_items", fetchedLineItems: data });
        },
        onError: error => showErrorToast(error),
    });

    return (
        <button
            type="button"
            onClick={sync}
            disabled={refreshMutation.isPending}
            aria-label="Sync accounts"
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-black/5 hover:text-foreground disabled:opacity-60"
        >
            {refreshMutation.isPending ? <Spinner size="sm" /> : <RefreshCw className="h-4 w-4" />}
            {!compact && <span>{refreshMutation.isPending ? "Syncing…" : "Sync accounts"}</span>}
        </button>
    );
}
