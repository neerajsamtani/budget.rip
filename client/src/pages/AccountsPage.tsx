import { Segmented } from "@/components/ui/segmented";
import React from "react";
import { useSearchParams } from "react-router-dom";
import TransactionsLedger from "../components/TransactionsLedger";
import ConnectedAccountsPage from "./ConnectedAccountsPage";

const Investments = React.lazy(() => import("@/components/Investments"));

type View = "accounts" | "transactions" | "investments";

export default function AccountsPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get("view");
    const view: View = requested === "transactions" || requested === "investments" ? requested : "accounts";

    return (
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8 md:py-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold text-foreground">Accounts</h1>
                <Segmented<View>
                    label="Show"
                    value={view}
                    options={[["accounts", "Accounts"], ["transactions", "Transactions"], ["investments", "Investments"]]}
                    onChange={next => setSearchParams(next === "accounts" ? {} : { view: next }, { replace: true })}
                />
            </div>
            {view === "accounts" ? <ConnectedAccountsPage /> : view === "transactions" ? <TransactionsLedger /> :
                <React.Suspense fallback={<p>Loading investments…</p>}><Investments /></React.Suspense>}
        </div>
    );
}
