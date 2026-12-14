import { useMemo, useState } from "react";
import { Option } from "../components/Autocomplete";
import type { EventInterface } from "./useApi";
import { Tag } from "../components/TagsField";
import { calculateEventTotal } from "../utils/eventHelpers";
import { CurrencyFormatter, DateFormatter } from "../utils/formatters";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";
import { LineItemInterface, useCategories, useTags, useUnfiledLineItems, useUpdateEvent } from "./useApi";

/** The edit form's state for an expense, shared by its page and the Spending drill-down's dialog. */
export function useEventEditor(event: EventInterface | undefined, lineItemsForEvent: LineItemInterface[], onSaved: () => void) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [overrideDate, setOverrideDate] = useState("");
  const [isDuplicateTransaction, setIsDuplicateTransaction] = useState(false);
  const [editingLineItemIds, setEditingLineItemIds] = useState<string[]>([]);

  const updateEventMutation = useUpdateEvent();
  const { data: existingTags, isLoading: isLoadingTags } = useTags();
  const { data: categories = [], isLoading: isLoadingCategories, isError: isCategoriesError } = useCategories();
  const { data: unreviewedLineItems = [] } = useUnfiledLineItems(isEditing);

  // The form starts from the expense as it is when editing begins, so a refetch can't overwrite what's being typed
  const startEditing = () => {
    if (!event) return;
    setName(event.name);
    setCategory(event.category);
    setTags((event.tags || []).map((tagName, index) => ({ id: `existing-${index}`, text: tagName })));
    setOverrideDate("");
    setIsDuplicateTransaction(event.is_duplicate_transaction || false);
    setEditingLineItemIds(event.line_items);
    setIsEditing(true);
  };

  // Line items currently in the event during editing (from both original event and newly added unreviewed items)
  const currentLineItems = useMemo(() => [
    ...lineItemsForEvent.filter(lineItem => editingLineItemIds.includes(lineItem.id)),
    ...unreviewedLineItems.filter(lineItem => editingLineItemIds.includes(lineItem.id)),
  ], [lineItemsForEvent, unreviewedLineItems, editingLineItemIds]);

  // Line items that can be added (unreviewed + any that were removed from this event)
  const availableLineItems = useMemo(() => [
    ...lineItemsForEvent.filter(lineItem => !editingLineItemIds.includes(lineItem.id)),
    ...unreviewedLineItems.filter(lineItem => !editingLineItemIds.includes(lineItem.id)),
  ], [lineItemsForEvent, unreviewedLineItems, editingLineItemIds]);

  const disableSave = !name || !category || category === "All" || editingLineItemIds.length === 0;

  const saveChanges = () => {
    if (!event) return;
    if (disableSave) {
      showErrorToast(new Error("Please fill in all required fields and ensure at least one line item"));
      return;
    }
    updateEventMutation.mutate({
      eventId: event.id,
      name,
      category,
      line_items: editingLineItemIds,
      date: overrideDate || undefined,
      is_duplicate_transaction: isDuplicateTransaction,
      tags: tags.map(tag => tag.text),
    }, {
      onSuccess: () => {
        showSuccessToast(name, "Updated Event");
        setIsEditing(false);
        onSaved();
      },
      onError: error => showErrorToast(error),
    });
  };

  const formProps = {
    name, setName, category, setCategory, categories, isLoadingCategories, isCategoriesError, tags, isLoadingTags,
    tagOptions: (existingTags || [])
      .filter(tag => !tags.some(selected => selected.text === tag.name))
      .map(tag => ({ value: tag.id, label: tag.name })),
    onRemoveTag: (tagId: string) => setTags(tags.filter(tag => tag.id !== tagId)),
    onAddTag: (option: Option) => {
      if (!tags.some(tag => tag.text === option.label)) setTags([...tags, { id: option.value, text: option.label }]);
    },
    overrideDate, setOverrideDate, isDuplicateTransaction, setIsDuplicateTransaction, currentLineItems, availableLineItems,
    lineItemOptions: availableLineItems.map(lineItem => ({
      value: lineItem.id,
      label: `${lineItem.description} - ${DateFormatter.format(lineItem.date * 1000)} (${CurrencyFormatter.format(Math.abs(lineItem.amount))})`,
    })),
    onRemoveLineItem: (lineItemId: string) => setEditingLineItemIds(ids => ids.filter(id => id !== lineItemId)),
    onAddLineItem: (lineItemId: string) => setEditingLineItemIds(ids => ids.includes(lineItemId) ? ids : [...ids, lineItemId]),
    total: calculateEventTotal(currentLineItems, isDuplicateTransaction),
    disableSave,
    isSaving: updateEventMutation.isPending,
    onCancel: () => setIsEditing(false),
    onSave: saveChanges,
  };

  return { isEditing, startEditing, formProps };
}
