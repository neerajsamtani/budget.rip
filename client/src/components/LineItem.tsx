import { EyeIcon, UserPenIcon } from "lucide-react";
import React from "react";
import { Link } from "react-router-dom";
import { LineItemInterface } from "../contexts/LineItemsContext";
import { CurrencyFormatter, DateFormatter } from "../utils/formatters";
import { transactionText } from "../utils/stringHelpers";
import { buttonVariants } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { StatusBadge } from "./ui/status-badge";
import { TableCell, TableRow } from "./ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./ui/tooltip";

interface LineItemProps {
    lineItem: LineItemInterface;
    showCheckBox?: boolean;
    isChecked?: boolean;
    onToggle?: (lineItemId: string) => void;
    detailPath?: string;
    // Renders an extra cell (or, on cards, a footer); pass null to keep the column empty for this row.
    suggestion?: React.ReactNode;
}

interface LineItemDisplayProps extends LineItemProps {
    isChecked: boolean;
    handleToggle: () => void;
    amountStatus?: 'success' | 'warning';
}

function ManualIcon() {
    return (
        <TooltipProvider>
            <Tooltip>
                <TooltipTrigger asChild>
                    <UserPenIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                </TooltipTrigger>
                <TooltipContent>
                    <p>Manual transaction</p>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

function TransactionSummary({ lineItem }: { lineItem: LineItemInterface }) {
    const { title, detail } = transactionText(lineItem);
    return (
        <div className="min-w-0">
            <p className="break-words font-medium text-foreground">{title}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <span className="shrink-0">{lineItem.payment_method}</span>
                {lineItem.is_manual && <ManualIcon />}
                {detail && (
                    <>
                        <span aria-hidden="true">•</span>
                        <span className="truncate" title={detail}>{detail}</span>
                    </>
                )}
            </p>
        </div>
    );
}

function LineItemActions({ detailPath, description }: { detailPath?: string; description: string }) {
    if (!detailPath) return null;

    return (
        <TooltipProvider>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Link
                        to={detailPath}
                        className={buttonVariants({ variant: "ghost", size: "icon", className: "h-8 w-8" })}
                        aria-label={`View details for ${description}`}
                    >
                        <EyeIcon className="h-4 w-4" />
                    </Link>
                </TooltipTrigger>
                <TooltipContent>
                    <p>View details</p>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

function LineItemCard({ lineItem, showCheckBox, isChecked, handleToggle, amountStatus, detailPath, suggestion }: LineItemDisplayProps) {
    const readableDate = DateFormatter.format(lineItem.date * 1000);

    return (
        <div className={`border-b p-3 last:border-b-0 ${isChecked ? 'bg-primary-light' : ''}`}>
            <div className="flex items-start gap-3">
                {showCheckBox && (
                    <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                            checked={isChecked}
                            onCheckedChange={handleToggle}
                            aria-label={`Select ${lineItem.description || "transaction"}`}
                        />
                    </div>
                )}
                <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start gap-2 mb-1">
                        <span className="text-sm text-muted-foreground">{readableDate}</span>
                        <div className="flex items-center gap-1">
                            <StatusBadge status={amountStatus ?? (lineItem.amount < 0 ? "success" : "warning")}>{CurrencyFormatter.format(Math.abs(lineItem.amount))}</StatusBadge>
                            <LineItemActions detailPath={detailPath} description={lineItem.description} />
                        </div>
                    </div>
                    <TransactionSummary lineItem={lineItem} />
                    {suggestion && <div className="mt-3 border-t pt-3">{suggestion}</div>}
                </div>
            </div>
        </div>
    );
}

function LineItemRow({ lineItem, showCheckBox, isChecked, handleToggle, amountStatus, detailPath, suggestion }: LineItemDisplayProps) {
    const readableDate = DateFormatter.format(lineItem.date * 1000);

    return (
        <TableRow data-state={isChecked ? 'selected' : undefined}>
            {showCheckBox && (
                <TableCell className="w-12" onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                        checked={isChecked}
                        onCheckedChange={handleToggle}
                        aria-label={`Select ${lineItem.description || "transaction"}`}
                    />
                </TableCell>
            )}
            <TableCell className="w-[8.5rem] whitespace-nowrap font-medium">
                {readableDate}
            </TableCell>
            <TableCell className="min-w-0 max-w-0 w-full">
                <TransactionSummary lineItem={lineItem} />
            </TableCell>
            {suggestion !== undefined && (
                <TableCell className="w-[26rem] min-w-[26rem]">{suggestion}</TableCell>
            )}
            <TableCell className="text-right">
                <StatusBadge status={amountStatus ?? (lineItem.amount < 0 ? "success" : "warning")}>{CurrencyFormatter.format(Math.abs(lineItem.amount))}</StatusBadge>
            </TableCell>
            {detailPath && (
                <TableCell className="w-12 text-right">
                    <LineItemActions detailPath={detailPath} description={lineItem.description} />
                </TableCell>
            )}
        </TableRow>
    );
}

const LineItem = React.memo(function LineItem({ lineItem, showCheckBox, isChecked = false, onToggle, detailPath, suggestion }: LineItemProps) {
    const handleToggle = onToggle ? () => onToggle(lineItem.id) : () => {};
    const props = { lineItem, showCheckBox, isChecked, handleToggle, detailPath, suggestion };
    return <LineItemRow {...props} />;
});

export default LineItem;

// Export the card component for use in mobile card lists
export { LineItemCard };
