export interface EventInterface {
    id: string;
    name: string;
    category: string;
    amount: number;
    date: number;
    line_items: string[];
    tags?: string[];
    is_duplicate_transaction?: boolean;
}
