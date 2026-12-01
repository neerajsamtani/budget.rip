import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useLinkAccounts } from "@/hooks/useApi";
import { useStripe } from "@stripe/react-stripe-js";
import { FinancialConnectionsSession } from "@stripe/stripe-js/types/api";
import React, { useState } from "react";
import { showErrorToast, showSuccessToast } from "../utils/toast-helpers";

// A Financial Connections session can only be collected once, so `onFinished` runs after every attempt
// to let the page start a fresh session for the next one.
export default function FinancialConnectionsForm({ fcsess_secret, onFinished }: { fcsess_secret: string, onFinished: () => void }) {
  const stripe = useStripe();
  const linkAccounts = useLinkAccounts();
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!stripe) return;

    setIsLoading(true);
    try {
      const result = await stripe.collectFinancialConnectionsAccounts({ clientSecret: fcsess_secret });
      if (result.error) {
        showErrorToast(new Error(result.error.message));
        return;
      }

      const accounts = result.financialConnectionsSession.accounts;
      if (accounts.length === 0) {
        showErrorToast(new Error("No accounts were linked"));
        return;
      }

      const { linked_account_ids, failed_account_ids } = await linkAccounts.mutateAsync(accounts.map(account => account.id));
      const namesOf = (ids: string[]) => accounts.filter(account => ids.includes(account.id)).map(accountName).join(", ");
      if (linked_account_ids.length > 0) {
        showSuccessToast(`Transactions will sync for ${namesOf(linked_account_ids)}`, "Accounts linked");
      }
      if (failed_account_ids.length > 0) {
        showErrorToast(new Error(`Could not subscribe to ${namesOf(failed_account_ids)}. Connect it again to retry.`));
      }
    } catch (error) {
      showErrorToast(error);
    } finally {
      setIsLoading(false);
      onFinished();
    }
  };

  return (
    <Button onClick={handleSubmit} disabled={isLoading || !stripe} id="submit">
      {isLoading ? <Spinner size="sm" /> : "Connect your bank"}
    </Button>
  );
}

const accountName = (account: FinancialConnectionsSession.Account) =>
  [account.institution_name, account.display_name].filter(Boolean).join(" ");
