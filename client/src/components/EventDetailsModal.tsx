import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveDialog, ResponsiveDialogDescription, ResponsiveDialogTitle, useIsMobile } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import React from 'react';
import { Body } from "../components/ui/typography";
import { LineItemInterface, useDeleteEvent } from '../hooks/useApi';
import { useEventEditor } from '../hooks/useEventEditor';
import { CurrencyFormatter, DateFormatter } from '../utils/formatters';
import { showErrorToast, showSuccessToast } from '../utils/toast-helpers';
import { AutoComplete, Option } from './Autocomplete';
import type { EventInterface } from '@/hooks/useApi';
import LineItem, { LineItemCard } from './LineItem';
import { Tag, TagsField } from './TagsField';
import { Spinner } from "./ui/spinner";

export interface ViewEventContentProps {
  event: EventInterface;
  lineItemsForEvent: LineItemInterface[];
  isLoadingLineItemsForEvent: boolean;
  isMobile: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

export function ViewEventContent({ event, lineItemsForEvent, isLoadingLineItemsForEvent, isMobile, onEdit, onDelete }: ViewEventContentProps) {
  return (
    <>
      <div className="flex flex-col gap-2 pb-4 border-b border-muted">
        <ResponsiveDialogTitle className="text-foreground">{event.name}</ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="text-muted-foreground">
          Category: <span className="font-medium text-primary">{event.category}</span>
        </ResponsiveDialogDescription>
      </div>
      <div className="space-y-6 py-4 overflow-y-auto max-h-[60vh]">
        {isMobile ? (
          <div className="rounded-xl bg-muted/50 border overflow-hidden">
            {isLoadingLineItemsForEvent ? (
              <div className="flex justify-center items-center p-4">
                <Spinner size="sm" />
              </div>
            ) : lineItemsForEvent.map(lineItem => (
              <LineItemCard
                key={lineItem.id}
                lineItem={lineItem}
              />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Transaction</TableHead>
                  <TableHead>Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoadingLineItemsForEvent ? (
                  <TableRow>
                    <TableCell colSpan={3} className="p-8 text-center">
                      <div className="flex justify-center items-center w-full">
                        <Spinner size="sm" />
                      </div>
                    </TableCell>
                  </TableRow>
                ) : lineItemsForEvent.map(lineItem =>
                  <LineItem key={lineItem.id} lineItem={lineItem} />
                )}
              </TableBody>
            </Table>
          </div>
        )}
        {event.tags && event.tags.length > 0 && (
          <div className="flex items-center gap-3">
            <Body className="font-medium text-foreground">Tags:</Body>
            <div className="flex flex-wrap gap-2">
              {event.tags.map((tag, index) => (
                <Badge key={index} className="bg-primary-dark text-white px-3 py-1">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className={`flex pt-4 border-t border-muted gap-3 ${isMobile ? "flex-col" : "justify-end"}`}>
        <Button onClick={onEdit} variant="secondary" className={isMobile ? "w-full" : "min-w-[100px]"}>
          Edit
        </Button>
        <Button onClick={onDelete} variant="destructive" className={isMobile ? "w-full" : "min-w-[100px]"}>
          Delete
        </Button>
      </div>
    </>
  );
}

export interface EditEventContentProps {
  name: string;
  setName: React.Dispatch<React.SetStateAction<string>>;
  category: string;
  setCategory: React.Dispatch<React.SetStateAction<string>>;
  categories: { id: string; name: string }[];
  isLoadingCategories: boolean;
  isCategoriesError: boolean;
  tags: Tag[];
  tagOptions: Option[];
  isLoadingTags: boolean;
  onRemoveTag: (_tagId: string) => void;
  onAddTag: (_option: Option) => void;
  overrideDate: string;
  setOverrideDate: React.Dispatch<React.SetStateAction<string>>;
  isDuplicateTransaction: boolean;
  setIsDuplicateTransaction: React.Dispatch<React.SetStateAction<boolean>>;
  currentLineItems: LineItemInterface[];
  availableLineItems: LineItemInterface[];
  lineItemOptions: Option[];
  isLoadingLineItemsForEvent: boolean;
  onRemoveLineItem: (_lineItemId: string) => void;
  onAddLineItem: (_lineItemId: string) => void;
  total: number;
  disableSave: boolean;
  isSaving: boolean;
  isMobile: boolean;
  titleAsDialog?: boolean;
  onCancel: () => void;
  onSave: () => void;
}

export function EditEventContent({
  name, setName,
  category, setCategory,
  categories, isLoadingCategories, isCategoriesError,
  tags, tagOptions, isLoadingTags, onRemoveTag, onAddTag,
  overrideDate, setOverrideDate,
  isDuplicateTransaction, setIsDuplicateTransaction,
  currentLineItems, availableLineItems, lineItemOptions,
  isLoadingLineItemsForEvent,
  onRemoveLineItem, onAddLineItem,
  total, disableSave, isSaving, isMobile,
  titleAsDialog = true,
  onCancel, onSave
}: EditEventContentProps) {
  return (
    <>
      <div className="flex flex-col gap-2 pb-4 border-b border-muted">
        {titleAsDialog ? (
          <>
            <ResponsiveDialogTitle className="text-foreground">Edit Event</ResponsiveDialogTitle>
            <ResponsiveDialogDescription className="text-muted-foreground">
              Modify event details and line items
            </ResponsiveDialogDescription>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold text-foreground">Edit Event</h2>
            <p className="text-sm text-muted-foreground">Modify event details and line items</p>
          </>
        )}
      </div>
      <div className="space-y-6 pt-4 pb-4 px-1 -mx-1 overflow-y-auto max-h-[60vh]">
        <div className="space-y-3">
          <Label htmlFor="edit-event-name" className="text-sm font-medium text-foreground">
            Event Name
          </Label>
          <Input
            id="edit-event-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full"
            placeholder="Enter a descriptive name for this event"
          />
        </div>

        <div className="space-y-3">
          <Label id="edit-category-label" className="text-sm font-medium text-foreground">
            Category
          </Label>
          <Select value={category} onValueChange={setCategory} disabled={isLoadingCategories}>
            <SelectTrigger className="w-full" aria-labelledby="edit-category-label">
              <SelectValue placeholder={isLoadingCategories ? "Loading..." : isCategoriesError ? "Error loading categories" : "Select a category"} />
            </SelectTrigger>
            <SelectContent className="bg-white border">
              {categories.map(cat => (
                <SelectItem key={cat.id} value={cat.name}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {isCategoriesError && (
            <p className="text-sm text-destructive">Failed to load categories. Please refresh the page.</p>
          )}
        </div>

        <TagsField
          id="edit-event-tags"
          tags={tags}
          tagOptions={tagOptions}
          isLoading={isLoadingTags}
          onRemoveTag={onRemoveTag}
          onAddTag={onAddTag}
        />

        <div className="space-y-3">
          <Label htmlFor="edit-override-date" className="text-sm font-medium text-foreground">
            Override Date (optional)
          </Label>
          <Input
            id="edit-override-date"
            type="date"
            value={overrideDate}
            onChange={(e) => setOverrideDate(e.target.value)}
            className="w-full"
          />
        </div>

        <div className="flex items-center space-x-3 p-4 bg-muted rounded-lg">
          <Checkbox
            id="edit-duplicate-transaction"
            checked={isDuplicateTransaction}
            onCheckedChange={() => setIsDuplicateTransaction(!isDuplicateTransaction)}
            className="border-primary data-[state=checked]:bg-primary"
          />
          <div className="space-y-1">
            <Label htmlFor="edit-duplicate-transaction" className="text-sm font-medium text-foreground cursor-pointer">
              Duplicate Transaction
            </Label>
            <Body className="text-muted-foreground text-xs">
              Check this if the transaction amount is double what it should be
            </Body>
          </div>
        </div>

        <div className="space-y-3">
          <Label className="text-sm font-medium text-foreground">
            Line Items ({currentLineItems.length})
          </Label>
          {availableLineItems.length > 0 && (
            <div className="space-y-2">
              <Label className="text-sm text-muted-foreground">Add line item</Label>
              <AutoComplete
                options={lineItemOptions}
                placeholder="Search for line items to add..."
                onValueChange={(option) => option && onAddLineItem(option.value)}
                isLoading={false}
                allowCreate={false}
                clearOnSelect={true}
              />
            </div>
          )}
          {isLoadingLineItemsForEvent ? (
            <div className="flex justify-center items-center p-4">
              <Spinner size="sm" />
            </div>
          ) : (
            <div className="rounded-xl bg-muted/50 border overflow-hidden">
              {currentLineItems.map(lineItem => (
                <div key={lineItem.id} className="flex items-center justify-between p-3 border-b last:border-b-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{lineItem.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {DateFormatter.format(lineItem.date * 1000)} • {CurrencyFormatter.format(Math.abs(lineItem.amount))}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveLineItem(lineItem.id)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10 ml-2"
                    disabled={currentLineItems.length <= 1}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className={`flex pt-4 border-t border-muted ${isMobile ? "flex-col gap-3" : "items-center justify-between"}`}>
        <div className="bg-muted px-4 py-2 rounded-lg">
          <Body className="text-sm font-medium text-foreground">
            Total: <span className="text-primary font-semibold">{CurrencyFormatter.format(total)}</span>
          </Body>
        </div>
        <div className={`flex gap-3 ${isMobile ? "flex-col" : ""}`}>
          <Button onClick={onCancel} variant="secondary" className={isMobile ? "w-full" : "min-w-[100px]"}>
            Cancel
          </Button>
          <Button
            onClick={onSave}
            disabled={disableSave || isSaving}
            className={isMobile ? "w-full" : "min-w-[100px]"}
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>
    </>
  );
}

export default function EventDetailsModal({ show, event, lineItemsForEvent, isLoadingLineItemsForEvent, onHide }:
  { show: boolean, event: EventInterface, lineItemsForEvent: LineItemInterface[], isLoadingLineItemsForEvent: boolean, onHide: () => void }) {
  const deleteEventMutation = useDeleteEvent();
  const isMobile = useIsMobile();
  const { isEditing, startEditing, formProps } = useEventEditor(event, lineItemsForEvent, onHide);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      formProps.onCancel();
      onHide();
    }
  };

  const deleteEvent = () => {
    deleteEventMutation.mutate(event.id, {
      onSuccess: () => {
        showSuccessToast(event.name, "Deleted Event");
        onHide();
      },
      onError: error => showErrorToast(error),
    });
  };

  return (
    <ResponsiveDialog open={show} onOpenChange={handleOpenChange} className={isMobile ? "" : "w-full !max-w-[56rem]"}>
      {isEditing ? (
        <EditEventContent {...formProps} isLoadingLineItemsForEvent={isLoadingLineItemsForEvent} isMobile={isMobile} />
      ) : (
        <ViewEventContent
          event={event}
          lineItemsForEvent={lineItemsForEvent}
          isLoadingLineItemsForEvent={isLoadingLineItemsForEvent}
          isMobile={isMobile}
          onEdit={startEditing}
          onDelete={deleteEvent}
        />
      )}
    </ResponsiveDialog>
  );
}
