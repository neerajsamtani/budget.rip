import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveDialog, useIsMobile } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import React, { useEffect, useState } from 'react';
import { Body } from "../components/ui/typography";
import { LineItemInterface, useLineItems, useLineItemsDispatch } from "../contexts/LineItemsContext";
import { EventHintSuggestion, useCategories, useCreateEvent, useEvaluateEventHints, useTags } from '../hooks/useApi';
import { useField } from '../hooks/useField';
import { calculateEventTotal } from '../utils/eventHelpers';
import { useEventCreatedToast } from '../hooks/useEventCreatedToast';
import { CurrencyFormatter, DateFormatter } from '../utils/formatters';
import defaultNameCleanup, { formatSuggestionSource, transactionText } from '../utils/stringHelpers';
import { showErrorToast } from '../utils/toast-helpers';
import { Option } from './Autocomplete';
import { Tag, TagsField } from './TagsField';
import { Spinner } from './ui/spinner';

interface CreateEventModalContentProps {
  initialName: string;
  initialCategory: string;
  initialSuggestion?: EventHintSuggestion | null;
  selectedLineItems: LineItemInterface[];
  selectedLineItemIds: string[];
  onClose: () => void;
  isLoadingHints: boolean;
}

/**
 * Inner component that manages form state. Uses key prop from parent to reset
 * when initial values change, eliminating the need for effects to sync state.
 */
function CreateEventModalContent({
  initialName,
  initialCategory,
  initialSuggestion,
  selectedLineItems,
  selectedLineItemIds,
  onClose,
  isLoadingHints,
}: CreateEventModalContentProps) {
  const createEventMutation = useCreateEvent();
  const lineItemsDispatch = useLineItemsDispatch();
  const announceEvent = useEventCreatedToast();

  // Form fields initialize with props - when parent changes the key, this component
  // remounts with fresh state using the new initial values
  const name = useField<string>("text", initialName);
  const category = useField("select", initialCategory);
  const date = useField<string>("date", "");
  const isDuplicateTransaction = useField<boolean>("checkbox", false);
  const [tags, setTags] = useState<Tag[]>([]);
  // Keep the explanation tied to the prefill the user started editing.
  const [suggestion] = useState(initialSuggestion);
  const categorySuggestionNote = suggestion?.source && suggestion.category
    ? `Suggested: ${suggestion.category} · ${formatSuggestionSource(suggestion)}`
    : undefined;

  const { data: existingTags, isLoading: isLoadingTags } = useTags();
  const { data: categories = [], isLoading: isLoadingCategories, isError: isCategoriesError } = useCategories();

  const tagOptions: Option[] = (existingTags || [])
    .filter(tag => !tags.some(t => t.text === tag.name))
    .map(tag => ({ value: tag.id, label: tag.name }));

  const handleTagSelect = (option: Option) => {
    if (!tags.some(tag => tag.text === option.label)) {
      setTags([...tags, { id: option.value, text: option.label }]);
    }
  };

  const removeTag = (tagId: string) => {
    setTags(tags.filter(tag => tag.id !== tagId));
  };

  const disableReason = selectedLineItemIds.length === 0 ? "Select transactions to group"
    : name.value === "" ? "Add an event name"
    : category.value === "" || category.value === "All" ? "Choose a category"
    : "";

  const total = React.useMemo(() => {
    return calculateEventTotal(selectedLineItems, isDuplicateTransaction.value);
  }, [selectedLineItems, isDuplicateTransaction.value]);

  const createEvent = async () => {
    const newEvent = {
      name: name.value,
      category: category.value,
      date: date.value || undefined,
      line_items: selectedLineItemIds,
      is_duplicate_transaction: isDuplicateTransaction.value,
      tags: tags.map(tag => tag.text)
    };
    onClose();
    try {
      const response = await createEventMutation.mutateAsync(newEvent) as { name?: string };
      lineItemsDispatch({ type: "remove_line_items", lineItemIds: selectedLineItemIds });
      // Correcting a hint's prefill would only add a rule that the hint outranks.
      const corrected = suggestion?.source !== 'event_hint' && (newEvent.name !== suggestion?.name || newEvent.category !== suggestion?.category);
      announceEvent(response.name || newEvent.name, selectedLineItems, categories.find(cat => cat.name === newEvent.category), corrected);
    } catch (error) {
      showErrorToast(error);
    }
  };

  const isMobile = useIsMobile();

  if (isLoadingCategories || isLoadingHints) {
    return (
      <div className="space-y-6 py-4 flex justify-center">
        <Spinner size="sm" className="text-muted-foreground" />
      </div>
    );
  } else if (isCategoriesError) {
    // We can swallow a hints error, but not a categories error
    return (
      <div className="space-y-6 py-4 flex justify-center">
        <Body className="text-sm text-destructive">Internal Error: Failed to load categories. Please try again later.</Body>
      </div>
    );
  } else {
    return (
      <>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-1 pt-4 pb-4 -mx-1">
          <ul aria-label="Selected transactions" className="max-h-36 divide-y overflow-y-auto rounded-lg border text-sm">
            {selectedLineItems.map(lineItem => (
              <li key={lineItem.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate text-foreground">{transactionText(lineItem).title}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {DateFormatter.format(lineItem.date * 1000)} · {CurrencyFormatter.format(lineItem.amount)}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-3">
            <Label htmlFor="event-name" className="text-sm font-medium text-foreground">
              Event Name
            </Label>
            <div className="relative">
              <Input
                id="event-name"
                type={name.type}
                value={name.value}
                onChange={name.onChange}
                className="w-full"
                placeholder="Enter a descriptive name for this event"
              />
            </div>
          </div>

          <div className="space-y-3">
            <Label id="category-label" className="text-sm font-medium text-foreground">
              Category
            </Label>
            <Select value={category.value} onValueChange={(value) => category.setCustomValue(value)}>
              <SelectTrigger
                className="w-full"
                aria-labelledby="category-label"
                aria-describedby={categorySuggestionNote ? 'category-suggestion-note' : undefined}
              >
                <SelectValue placeholder="Select a category" />
              </SelectTrigger>
              <SelectContent className="bg-white border">
                {categories.map(cat => (
                  <SelectItem key={cat.id} value={cat.name}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {categorySuggestionNote && (
              <p id="category-suggestion-note" className="font-body text-xs text-muted-foreground">
                {categorySuggestionNote}
              </p>
            )}
          </div>

          <TagsField
            id="event-tags"
            tags={tags}
            tagOptions={tagOptions}
            isLoading={isLoadingTags}
            onRemoveTag={removeTag}
            onAddTag={handleTagSelect}
          />

          <details className="group rounded-lg border">
            <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium text-foreground">More options</summary>
            <div className="space-y-6 border-t p-4">
              <div className="space-y-3">
                <Label htmlFor="override-date-input" className="text-sm font-medium text-foreground">
                  Override Date (optional)
                </Label>
                <Input
                  id="override-date-input"
                  type={date.type}
                  value={date.value}
                  onChange={date.onChange}
                  className="w-full"
                />
              </div>

              <div className="flex items-start space-x-3">
                <Checkbox
                  id="duplicate-transaction"
                  checked={isDuplicateTransaction.value}
                  onCheckedChange={() => isDuplicateTransaction.setCustomValue(!isDuplicateTransaction.value)}
                  className="mt-0.5 border-primary data-[state=checked]:bg-primary"
                />
                <div className="space-y-1">
                  <Label htmlFor="duplicate-transaction" className="text-sm font-medium text-foreground cursor-pointer">
                    Same purchase recorded twice
                  </Label>
                  <Body className="text-muted-foreground text-xs">
                    Count one transaction's amount instead of adding them up
                  </Body>
                </div>
              </div>
            </div>
          </details>
        </div>

        <div className={`flex shrink-0 pt-4 border-t border-muted ${isMobile ? "flex-col gap-3" : "items-center justify-between"}`}>
          <div className="bg-muted px-4 py-2 rounded-lg">
            <Body className="text-sm font-medium text-foreground">
              Total: <span className="text-primary font-semibold">{CurrencyFormatter.format(total)}</span>
            </Body>
          </div>
          <div className={`flex gap-3 ${isMobile ? "flex-col" : "items-center"}`}>
            {disableReason && <p className="text-sm text-muted-foreground">{disableReason}</p>}
            <Button onClick={onClose} variant="secondary" className={isMobile ? "w-full" : "min-w-[100px]"}>
              Cancel
            </Button>
            <Button
              onClick={createEvent}
              disabled={!!disableReason}
              className={isMobile ? "w-full" : "min-w-[100px]"}
            >
              Create Event
            </Button>
          </div>
        </div>
      </>
    );
  }
}

/**
 * Parent component that handles data fetching and computes initial form values.
 * Uses a key prop to reset the inner component when values should change.
 */
export default function CreateEventModal({ show, onHide }: { show: boolean, onHide: () => void }) {
  const { lineItems } = useLineItems();

  const selectedLineItems = (lineItems || []).filter(lineItem => lineItem.isSelected);
  const selectedLineItemIds = selectedLineItems.map(lineItem => lineItem.id);

  // Fetch prefill suggestion from server when line items are selected
  const { data: prefillSuggestion, isLoading: isLoadingHints, isError: isHintsError } = useEvaluateEventHints(
    selectedLineItemIds,
    show && selectedLineItemIds.length > 0
  );

  // Show error toast when hints fail to load
  useEffect(() => {
    if (show && isHintsError) {
      showErrorToast("Failed to load event hints. Using default name.");
    }
  }, [show, isHintsError]);

  // Compute initial values based on current state
  const computeInitialValues = () => {
    if (isLoadingHints || selectedLineItems.length === 0) {
      return { name: "", category: "" };
    }
    if (prefillSuggestion) {
      return {
        name: prefillSuggestion.name,
        category: prefillSuggestion.category || "",
      };
    }
    return {
      name: defaultNameCleanup(selectedLineItems[0].description),
      category: "",
    };
  };

  const initialValues = computeInitialValues();

  // Key changes when form should reset:
  // - show: reset when modal opens/closes
  // - isLoadingHints: remount when loading finishes to apply prefill
  // - selectedLineItemIds: reset when selection changes
  const formKey = `${show}-${isLoadingHints}-${selectedLineItemIds.join(',')}`;

  const isMobile = useIsMobile();
  const dialogClassName = isMobile
    ? "h-[calc(100dvh-1rem)] overflow-hidden pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    : "flex w-full !max-w-[42rem] flex-col overflow-hidden";

  return (
    <ResponsiveDialog open={show} onOpenChange={onHide} className={dialogClassName}>
      <div className="flex shrink-0 flex-col gap-2 pb-4 border-b border-muted">
        <h3 className="text-lg font-semibold text-foreground">New Event Details</h3>
        <p className="text-muted-foreground text-sm">
          Create a financial event from your selected transactions
        </p>
      </div>
      <CreateEventModalContent
        key={formKey}
        initialName={initialValues.name}
        initialCategory={initialValues.category}
        initialSuggestion={prefillSuggestion}
        selectedLineItems={selectedLineItems}
        selectedLineItemIds={selectedLineItemIds}
        onClose={onHide}
        isLoadingHints={isLoadingHints}
      />
    </ResponsiveDialog>
  );
}
