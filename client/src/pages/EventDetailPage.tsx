import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Body, H1 } from "@/components/ui/typography";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import React, { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { EditEventContent } from "../components/EventDetailsModal";
import { useEventEditor } from "../hooks/useEventEditor";
import LineItem, { LineItemCard } from "../components/LineItem";
import { PageContainer } from "../components/ui/layout";
import { useIsMobile } from "../components/ui/responsive-dialog";
import { LineItemInterface, useDeleteEvent, useEvent, useEventLineItems } from "../hooks/useApi";
import { Money } from "../components/Money";
import { DateFormatter } from "../utils/formatters";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

function uniqueValues(values: Array<string | null | undefined>) {
    return Array.from(new Set(values.filter(Boolean) as string[]));
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1">
            <dt className="text-sm font-medium text-foreground">{label}</dt>
            <dd className="text-sm text-muted-foreground break-words">{children}</dd>
        </div>
    );
}

function LinkedLineItems({ excluded, lineItems, isLoading, error, returnTo }: { excluded: string[]; lineItems: LineItemInterface[]; isLoading: boolean; error: unknown; returnTo: string }) {
    if (isLoading) {
        return (
            <div className="flex justify-center py-8">
                <Spinner size="md" className="text-muted-foreground" />
            </div>
        );
    }

    if (error) {
        return <div className="p-4 text-center text-destructive">Error loading line items. Please try again.</div>;
    }

    if (lineItems.length === 0) {
        return <div className="p-4 text-center text-muted-foreground">No linked line items found</div>;
    }

    const detailPath = (lineItemId: string) => `/line_items/${lineItemId}?returnTo=${encodeURIComponent(returnTo)}`;

    return (
        <>
            <div className="md:hidden rounded-xl bg-white shadow-sm border overflow-hidden">
                {lineItems.map(lineItem => (
                    <LineItemCard
                        key={lineItem.id}
                        lineItem={lineItem} excluded={excluded.includes(lineItem.id)}
                        detailPath={detailPath(lineItem.id)}
                    />
                ))}
            </div>
            <div className="hidden md:block">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Transaction</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                            <TableHead className="w-12 text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {lineItems.map(lineItem => (
                            <LineItem key={lineItem.id} lineItem={lineItem} excluded={excluded.includes(lineItem.id)} detailPath={detailPath(lineItem.id)} />
                        ))}
                    </TableBody>
                </Table>
            </div>
        </>
    );
}

export default function EventDetailPage() {
    const { eventId = "" } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const isMobile = useIsMobile();
    // Spending links here with its period in the query string, so Back returns to the same month or year
    const listPath = `/${location.search}`;

    const { data: event, isLoading: isLoadingEvent, error: eventError } = useEvent(eventId);
    const { data: lineItemsForEvent = [], isLoading: isLoadingLineItemsForEvent, error: lineItemsError } = useEventLineItems(eventId);

    const [showMoreActions, setShowMoreActions] = useState(false);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

    const deleteEventMutation = useDeleteEvent();
    const { isEditing, startEditing, formProps } = useEventEditor(event, lineItemsForEvent, () => {});
    const paymentMethods = uniqueValues(lineItemsForEvent.map(lineItem => lineItem.payment_method));
    const responsibleParties = uniqueValues(lineItemsForEvent.map(lineItem => lineItem.responsible_party));

    const deleteEvent = () => {
        if (!event) return;
        deleteEventMutation.mutate(event.id, {
            onSuccess: () => {
                showSuccessToast(event.name, "Deleted Event");
                navigate(listPath);
            },
            onError: (error) => {
                showErrorToast(error);
            }
        });
    };

    if (isLoadingEvent) {
        return (
            <PageContainer>
                <div className="space-y-6">
                    <Skeleton className="h-6 w-32" />
                    <Skeleton className="h-12 w-80" />
                    <Skeleton className="h-64 w-full" />
                </div>
            </PageContainer>
        );
    }

    if (eventError || !event) {
        return (
            <PageContainer>
                <div className="space-y-4">
                    <Button asChild variant="ghost" size="sm">
                        <Link to={listPath}>
                            <ArrowLeft className="h-4 w-4" />
                            Spending
                        </Link>
                    </Button>
                    <div className="rounded-xl border bg-white p-6">
                        <H1>Event not found</H1>
                        <Body className="text-muted-foreground">This event could not be loaded.</Body>
                    </div>
                </div>
            </PageContainer>
        );
    }

    return (
        <PageContainer>
            <div className="space-y-6">
                <Button asChild variant="ghost" size="sm">
                    <Link to={listPath}>
                        <ArrowLeft className="h-4 w-4" />
                        Spending
                    </Link>
                </Button>

                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                            <H1 className="min-w-0 w-full break-words text-[30px] tracking-normal sm:w-auto">{event.name}</H1>
                            <Money amount={event.amount} className="text-2xl font-semibold text-foreground" />
                            <Badge className="max-w-full truncate bg-muted text-foreground border hover:bg-muted">{event.category}</Badge>
                            {event.tags?.map(tag => (
                                <Badge key={tag} className="max-w-full truncate bg-primary-dark text-white px-2 py-1">{tag}</Badge>
                            ))}
                        </div>
                    </div>
                    <div className="flex w-full items-start justify-end gap-2 sm:w-auto">
                        <Button variant="secondary" size="sm" onClick={startEditing} className="flex-1 sm:flex-none">
                            <Pencil className="h-4 w-4" />
                            Edit
                        </Button>
                        <Popover open={showMoreActions} onOpenChange={setShowMoreActions}>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm">
                                    More actions
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" role="menu" className="w-48 p-1">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    role="menuitem"
                                    className="w-full justify-start text-semantic-error hover:text-semantic-error"
                                    onClick={() => {
                                        setShowMoreActions(false);
                                        setIsDeleteDialogOpen(true);
                                    }}
                                >
                                    <Trash2 className="h-4 w-4" />
                                    Delete event
                                </Button>
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>

                {/* Rendered outside the popover so closing the menu does not unmount the dialog. */}
                <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete {event.name}?</AlertDialogTitle>
                            <AlertDialogDescription>
                                This removes the event and unlinks its line items. The linked line items remain available in Budgit.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={deleteEvent}
                                disabled={deleteEventMutation.isPending}
                                className="bg-semantic-error text-white hover:bg-semantic-error-dark"
                            >
                                {deleteEventMutation.isPending ? "Deleting..." : "Delete event"}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>

                {isEditing ? (
                    <div className="rounded-xl border bg-white p-4 md:p-6">
                        <EditEventContent
                            {...formProps}
                            isLoadingLineItemsForEvent={isLoadingLineItemsForEvent}
                            isMobile={isMobile}
                            titleAsDialog={false}
                        />
                    </div>
                ) : (
                    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                        <main className="space-y-6">
                            <section className="space-y-3">
                                <h2 className="text-xl font-semibold text-foreground">Linked line items</h2>
                                <LinkedLineItems
                                    excluded={event.excluded_line_items}
                                    lineItems={lineItemsForEvent}
                                    isLoading={isLoadingLineItemsForEvent}
                                    error={lineItemsError}
                                    returnTo={`${location.pathname}${location.search}`}
                                />
                            </section>
                        </main>

                        <aside className="order-first space-y-3 lg:order-none">
                            <h2 className="text-xl font-semibold text-foreground">Details</h2>
                            <div className="rounded-xl border bg-white p-4 md:p-5">
                                <dl className="space-y-4">
                                    <DetailRow label="Date">{DateFormatter.format(event.date * 1000)}</DetailRow>
                                    <DetailRow label="Line items">{lineItemsForEvent.length}</DetailRow>
                                    <DetailRow label="Payment methods">{paymentMethods.length ? paymentMethods.join(", ") : "-"}</DetailRow>
                                    <DetailRow label="Responsible parties">{responsibleParties.length ? responsibleParties.join(", ") : "-"}</DetailRow>
                                </dl>
                                <details className="mt-5 border-t pt-4" onToggle={(event) => setShowTechnicalDetails(event.currentTarget.open)}>
                                    <summary className="cursor-pointer text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                        Technical details
                                    </summary>
                                    {showTechnicalDetails && (
                                        <dl className="mt-4 space-y-4">
                                            <DetailRow label="Event ID">{event.id}</DetailRow>
                                            <DetailRow label="Category">{event.category}</DetailRow>
                                            <DetailRow label="Tags">{event.tags?.length ? event.tags.join(", ") : "-"}</DetailRow>
                                        </dl>
                                    )}
                                </details>
                            </div>
                        </aside>
                    </div>
                )}
            </div>
        </PageContainer>
    );
}
