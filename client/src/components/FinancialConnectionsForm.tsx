import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSaveBankAccounts } from "@/hooks/useApi";
import { showErrorToast, showSuccessToast } from "@/utils/toast-helpers";
import { useStripe } from "@stripe/react-stripe-js";
import type { FinancialConnectionsSession } from "@stripe/stripe-js/types/api";
import React, { useState } from "react";

type Account = FinancialConnectionsSession.Account;

export default function FinancialConnectionsForm({ fcsess_secret, setStripeAccounts }: {
  fcsess_secret: string, setStripeAccounts: (accounts: Account[]) => void
}) {
  const stripe = useStripe();
  const save = useSaveBankAccounts();
  const [collecting, setCollecting] = useState(false);
  const [pending, setPending] = useState<Account[]>([]);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [choices, setChoices] = useState<NonNullable<typeof save.data>>({});

  const storeAccounts = async (accounts: Account[]) => {
    try {
      const matches = await save.mutateAsync(accounts.map(account =>
        decisions[account.id] ? { ...account, replaces: decisions[account.id] } : account
      ));
      if (matches && Object.keys(matches).length) {
        setPending(accounts);
        setChoices(matches);
        return;
      }
      showSuccessToast(`Saved ${accounts.length} bank account(s)`, "Accounts Created");
      setStripeAccounts(accounts);
    } catch (error) {
      showErrorToast(error);
    }
  };

  const connect = async () => {
    if (!stripe) return;
    setCollecting(true);
    try {
      const result = await stripe.collectFinancialConnectionsAccounts({ clientSecret: fcsess_secret });
      if (result.error) {
        showErrorToast(new Error(`${result.error.message} Please refresh the page and try again.`));
      } else if (!result.financialConnectionsSession.accounts.length) {
        showErrorToast(new Error("No new accounts were linked"));
      } else {
        await storeAccounts(result.financialConnectionsSession.accounts);
      }
    } finally {
      setCollecting(false);
    }
  };

  if (pending.length) {
    const unresolved = pending.filter(account => choices[account.id]);
    return (
      <div className="max-w-lg space-y-3 rounded-xl border bg-white p-4">
        <h3 className="font-medium">Have you connected this account before?</h3>
        <p className="text-sm text-muted-foreground">
          Choose the account to replace. Its history and filed expenses will stay in place.
          If unsure, keep the accounts separate.
        </p>
        {unresolved.map(account => (
          <label key={account.id} className="block text-sm font-medium">
            {[account.institution_name, account.display_name, account.subcategory, account.last4].filter(Boolean).join(" · ")}
            <select className="mt-1 block w-full rounded-md border bg-white p-2 font-normal"
              value={decisions[account.id] ?? ""}
              onChange={event => setDecisions({ ...decisions, [account.id]: event.target.value })}>
              <option value="" disabled>Choose an account</option>
              {choices[account.id].map(choice => (
                <option key={choice.id} value={choice.id} disabled={Object.values(decisions).includes(choice.id) && decisions[account.id] !== choice.id}>
                  Replace {choice.label}
                </option>
              ))}
              <option value="new">Keep as a separate account</option>
            </select>
          </label>
        ))}
        <p className="text-sm text-muted-foreground">
          Review unmatched transactions in the Inbox. For a duplicate, link it to the original expense and choose <strong>Exclude from total</strong>.
        </p>
        <Button disabled={save.isPending || unresolved.some(account => !decisions[account.id])}
          onClick={() => storeAccounts(pending)}>Save accounts</Button>
      </div>
    );
  }

  return (
    <Button onClick={connect} disabled={collecting || !stripe} id="submit">
      <span id="button-text">{collecting ? <Spinner size="sm" /> : "Connect your bank"}</span>
    </Button>
  );
}
