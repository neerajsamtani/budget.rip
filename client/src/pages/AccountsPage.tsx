import { Segmented } from "@/components/ui/segmented";
import { Stripe } from "@stripe/stripe-js";
import React from "react";
import { useSearchParams } from "react-router-dom";
import TransactionsLedger from "../components/TransactionsLedger";
import ConnectedAccountsPage from "./ConnectedAccountsPage";

type View = "accounts" | "transactions";

export default function AccountsPage({ stripePromise }: { stripePromise: Promise<Stripe | null> }) {
    const [searchParams, setSearchParams] = useSearchParams();
    const view: View = searchParams.get("view") === "transactions" ? "transactions" : "accounts";

    return (
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8 md:py-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold text-foreground">Accounts</h1>
                <Segmented<View>
                    label="Show"
                    value={view}
                    options={[["accounts", "Accounts"], ["transactions", "Transactions"]]}
                    onChange={next => setSearchParams(next === "accounts" ? {} : { view: next }, { replace: true })}
                />
            </div>
            {view === "accounts" ? <ConnectedAccountsPage stripePromise={stripePromise} embedded /> : <TransactionsLedger />}
        </div>
    );
}
