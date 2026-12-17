import React from "react";
import { toast } from "sonner";
import { TOAST_DURATION } from "@/constants/ui";

export function showFiledToast(description: string, undo?: () => void): void {
    toast.custom(id => (
        <div role="status" data-filing-toast className="flex w-full items-center gap-2 rounded-lg border bg-white px-3 text-sm text-foreground shadow-md">
            <span className="shrink-0 font-semibold text-emerald-700">Filed</span>
            <span className="min-w-0 flex-1 truncate">{description}</span>
            <button
                type="button"
                className="min-h-11 shrink-0 px-2 font-semibold text-primary-dark"
                onClick={() => {
                    toast.dismiss(id);
                    undo?.();
                }}
            >{undo ? "Undo" : "Dismiss"}</button>
        </div>
    ), {
        id: "filed",
        position: "bottom-center",
        duration: undo ? TOAST_DURATION * 3 : TOAST_DURATION,
        style: { width: "min(356px, calc(100vw - 2rem))", bottom: "calc(4.5rem + env(safe-area-inset-bottom))" },
    });
}
