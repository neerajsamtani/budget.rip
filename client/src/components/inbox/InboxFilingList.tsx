import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Money } from "@/components/Money";
import { useCategoryColor } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { LineItemInterface, useAcceptEventSuggestion, useDeleteEvent, useUnfiledLineItems } from "@/hooks/useApi";
import { DateFormatter, groupByDay } from "@/utils/formatters";
import { transactionText } from "@/utils/stringHelpers";
import { showErrorToast } from "@/utils/toast-helpers";
import { showFiledToast } from "@/utils/filingToast";
import { Check } from "lucide-react";
import React, { useMemo, useRef, useState } from "react";

const DayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

type SourceLine = (lineItem: LineItemInterface) => string;
type Suggestion = NonNullable<LineItemInterface["event_suggestion"]>;

function isSuggestionReady(suggestion: Suggestion | null | undefined): suggestion is Suggestion {
    if (!suggestion?.name.trim() || !suggestion.category || !suggestion.category_id) return false;
    if (suggestion.source === "event_hint") return !!suggestion.active_hint_id;
    const confidence = suggestion.source_metadata?.confidence_level;
    const selectedCount = suggestion.source_metadata?.selected_count;
    return suggestion.source === "stripe_personal_finance"
        && (confidence === "high" || confidence === "very_high")
        && (selectedCount === undefined || selectedCount === 1);
}

function InboxRow({
    lineItem,
    selected,
    busy,
    renderSource,
    sourceLine,
    onSelect,
    onQuickFile,
}: {
    lineItem: LineItemInterface;
    selected: boolean;
    busy: boolean;
    renderSource: (source?: string) => React.ReactNode;
    sourceLine: SourceLine;
    onSelect: (id: string) => void;
    onQuickFile: (lineItem: LineItemInterface) => void;
}) {
    const suggestion = lineItem.event_suggestion;
    const categoryColor = useCategoryColor();
    const touchStart = useRef<{ x: number; y: number } | null>(null);
    const ignoreNextClick = useRef(false);

    const canQuickFile = !selected && isSuggestionReady(suggestion);
    const handlePointerDown = (event: React.PointerEvent<HTMLLIElement>) => {
        if (event.pointerType && event.pointerType !== "touch") return;
        if ((event.target as HTMLElement).closest("[data-swipe-block]")) return;
        ignoreNextClick.current = false;
        touchStart.current = { x: event.clientX, y: event.clientY };
    };
    const handlePointerUp = (event: React.PointerEvent<HTMLLIElement>) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || (event.pointerType && event.pointerType !== "touch")) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dy) > 40 || Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        ignoreNextClick.current = true;
        if (dx < 0) onSelect(lineItem.id);
        else if (canQuickFile && !busy) onQuickFile(lineItem);
    };
    const handleClick = () => {
        if (ignoreNextClick.current) {
            ignoreNextClick.current = false;
            return;
        }
        onSelect(lineItem.id);
    };
    const { title } = transactionText(lineItem);

    return (
        <li
            className="relative touch-pan-y"
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => { touchStart.current = null; }}
        >
            <div className={cn("flex min-h-14 items-center gap-1 border-l-2 px-3 py-2 sm:gap-2 sm:px-4", selected ? "border-primary bg-primary-light/70" : "border-transparent hover:bg-gray-50")}>
                <button
                    type="button"
                    onClick={handleClick}
                    aria-current={selected || undefined}
                    className={cn(
                        "flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left transition-colors active:bg-gray-100 sm:gap-3",
                        "text-foreground"
                    )}
                >
                    {renderSource(lineItem.source)}
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{title}</span>
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground sm:text-sm">
                            {suggestion?.category && (
                                <>
                                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(suggestion.category) }} />
                                    <span className="shrink-0">{suggestion.category}? ·</span>
                                </>
                            )}
                            <span className="truncate">{sourceLine(lineItem)}</span>
                        </span>
                    </span>
                    <Money amount={lineItem.amount} className="shrink-0 font-medium text-foreground" />
                </button>
                {canQuickFile && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 shrink-0 gap-1.5 rounded-full px-2 text-xs text-primary-dark sm:px-3 sm:text-sm"
                        aria-label={`File ${title} as ${suggestion?.name} · ${suggestion?.category}`}
                        title={`File using ${suggestion?.category} suggestion`}
                        disabled={busy}
                        data-swipe-block
                        onClick={() => onQuickFile(lineItem)}
                    >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>File</span>
                    </Button>
                )}
            </div>
        </li>
    );
}

export default function InboxFilingList({
    lineItems,
    selectedId,
    onSelect,
    renderSource,
    sourceLine,
}: {
    lineItems: LineItemInterface[];
    selectedId?: string;
    onSelect: (id: string) => void;
    renderSource: (source?: string) => React.ReactNode;
    sourceLine: SourceLine;
}) {
    const days = useMemo(() => groupByDay(lineItems, DayFormatter), [lineItems]);
    const [reviewId, setReviewId] = useState<string>();
    const accept = useAcceptEventSuggestion();
    const remove = useDeleteEvent();
    const { refetch } = useUnfiledLineItems();
    const [busy, setBusy] = useState(false);
    const groups = useMemo(() => {
        const byRule = new Map<string, { match: Suggestion; items: LineItemInterface[] }>();
        for (const item of lineItems) {
            const match = item.event_suggestion;
            if (item.id === selectedId || !isSuggestionReady(match) || match.source !== "event_hint" || !match.active_hint_id) continue;
            const key = JSON.stringify([match.active_hint_id, match.name, match.category_id]);
            const group = byRule.get(key) ?? { match, items: [] };
            group.items.push(item);
            byRule.set(key, group);
        }
        return [...byRule].filter(([, group]) => group.items.length > 1);
    }, [lineItems, selectedId]);
    const visibleGroup = groups.find(([id]) => id === reviewId)?.[1];

    const undo = async (ids: string[]) => {
        const results = await Promise.allSettled(ids.map(id => remove.mutateAsync(id)));
        await refetch();
        const failed = results.filter(result => result.status === "rejected");
        if (failed.length) showErrorToast(new Error(`Could not undo ${failed.length} of ${ids.length} expenses`));
    };

    const file = async (items: LineItemInterface[]) => {
        if (busy) return;
        setReviewId(undefined);
        setBusy(true);
        const filed: string[] = [];
        try {
            // Keep each purchase on its own date. Stop at the first failure and offer Undo for the successful subset.
            for (const item of items) {
                const suggestion = item.event_suggestion;
                if (!isSuggestionReady(suggestion)) break;
                const event = await accept.mutateAsync({
                    suggestionId: suggestion.id,
                    name: suggestion.name.trim(),
                    categoryId: suggestion.category_id ?? undefined,
                });
                filed.push(event.id);
            }
        } catch (error) {
            showErrorToast(error, items.length === 1 ? "Couldn’t file suggestion" : `Filed ${filed.length} of ${items.length}`);
        } finally {
            setBusy(false);
        }
        if (!filed.length) return;
        const match = items[0].event_suggestion!;
        const description = items.length > 1 ? `${filed.length} of ${items.length} · ${match.name}` : `${match.name} · ${match.category}`;
        showFiledToast(description, () => { void undo(filed); });
    };

    return (
        <div>
            <p className="px-4 pb-2 text-xs text-muted-foreground lg:hidden">Swipe left to review · swipe right to file a suggestion</p>
            {groups.map(([id, group]) => (
                <button key={id} type="button" disabled={busy} className="mx-4 mb-2 flex min-h-11 w-[calc(100%-2rem)] items-center gap-2 rounded-lg bg-[#F4F6FA] px-3 text-sm" onClick={() => setReviewId(id)}>
                    <span className="min-w-0 flex-1 truncate text-left">{group.match.matched_hint_name}</span>
                    <span className="shrink-0 font-medium text-primary-dark">Review {group.items.length} together →</span>
                </button>
            ))}
            {days.map(([day, items]) => (
                <section key={day} aria-label={day}>
                    <h2 className="sticky top-0 z-10 bg-white/95 px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">{day}</h2>
                    <ul>
                        {items.map(lineItem => (
                            <InboxRow
                                key={lineItem.id}
                                lineItem={lineItem}
                                selected={lineItem.id === selectedId}
                                busy={busy}
                                renderSource={renderSource}
                                sourceLine={sourceLine}
                                onSelect={onSelect}
                                onQuickFile={item => { void file([item]); }}
                            />
                        ))}
                    </ul>
                </section>
            ))}
            <Dialog open={!!visibleGroup} onOpenChange={open => { if (!open) setReviewId(undefined); }}>
                <DialogContent className="max-h-[92dvh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Review {visibleGroup?.match.matched_hint_name}</DialogTitle>
                        <DialogDescription>
                            Each transaction will be filed separately on its original date.
                        </DialogDescription>
                    </DialogHeader>
                    {visibleGroup && (
                        <>
                            <ul aria-label="Transactions to file together" className="max-h-[35dvh] space-y-2 overflow-y-auto rounded-md border p-3">
                                {visibleGroup.items.map(item => (
                                    <li key={item.id} className="flex min-w-0 items-center gap-3 text-sm">
                                        <span className="min-w-0 flex-1 truncate">{DateFormatter.format(item.date * 1000)} · {transactionText(item).title}</span>
                                        <Money amount={item.amount} className="shrink-0" />
                                    </li>
                                ))}
                            </ul>
                            <p className="flex flex-col gap-1 text-sm font-medium sm:flex-row sm:justify-between">
                                <span className="min-w-0">{visibleGroup.items.length} transactions · {visibleGroup.match.name} · {visibleGroup.match.category}</span>
                                <Money amount={visibleGroup.items.reduce((total, item) => total + item.amount, 0)} className="shrink-0" />
                            </p>
                        </>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setReviewId(undefined)} disabled={busy}>Cancel</Button>
                        <Button type="button" onClick={() => { if (visibleGroup) void file(visibleGroup.items); }} disabled={busy || !visibleGroup}>
                            {busy ? "Filing…" : `File ${visibleGroup?.items.length ?? 0} together`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
