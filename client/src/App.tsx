import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { loadStripe } from "@stripe/stripe-js";
import { Inbox, Landmark, LogOut, PieChart, RefreshCw, Settings } from "lucide-react";
import React, { Suspense } from "react";
import { NavLink, Route, BrowserRouter as Router, Routes } from "react-router-dom";
import { ProtectedRoute, PublicOnlyRoute } from "./components/ProtectedRoute";
import { useAuth } from "./contexts/AuthContext";
import { useLineItems, useLineItemsDispatch } from "./contexts/LineItemsContext";
import { useRefreshAllData } from "./hooks/useApi";
import { showErrorToast, showSuccessToast } from "./utils/toast-helpers";

const ConnectedAccountsPage = React.lazy(() => import("./pages/ConnectedAccountsPage"));
const EventDetailPage = React.lazy(() => import("./pages/EventDetailPage"));
const EventsPage = React.lazy(() => import("./pages/EventsPage"));
const GraphsPage = React.lazy(() => import("./pages/GraphsPage"));
const InboxPage = React.lazy(() => import("./pages/InboxPage"));
const LineItemDetailPage = React.lazy(() => import("./pages/LineItemDetailPage"));
const LineItemsPage = React.lazy(() => import("./pages/LineItemsPage"));
const LineItemsToReviewPage = React.lazy(() => import("./pages/LineItemsToReviewPage"));
const LoginPage = React.lazy(() => import("./pages/LoginPage"));
const SettingsPage = React.lazy(() => import("./pages/SettingsPage"));
const SpendingPage = React.lazy(() => import("./pages/SpendingPage"));

// Call loadStripe outside of a component's render to avoid recreating the Stripe object on every render.
const STRIPE_PUBLIC_KEY = String(import.meta.env.VITE_STRIPE_PUBLIC_KEY);
const stripePromise = loadStripe(STRIPE_PUBLIC_KEY);

function useNavItems() {
  const { lineItems } = useLineItems();
  return [
    { to: "/inbox", label: "Inbox", icon: Inbox, count: lineItems.length },
    { to: "/", label: "Spending", icon: PieChart, end: true },
    { to: "/accounts", label: "Accounts", icon: Landmark },
  ];
}

function SyncButton({ compact = false }: { compact?: boolean }) {
  const lineItemsDispatch = useLineItemsDispatch();
  const refreshMutation = useRefreshAllData();
  const sync = () => refreshMutation.mutate(undefined, {
    onSuccess: (data) => {
      showSuccessToast("Everything is up to date", "Synced");
      lineItemsDispatch({ type: "populate_line_items", fetchedLineItems: data });
    },
    onError: error => showErrorToast(error),
  });

  return (
    <button
      type="button"
      onClick={sync}
      disabled={refreshMutation.isPending}
      aria-label="Sync accounts"
      className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-black/5 hover:text-foreground disabled:opacity-60"
    >
      {refreshMutation.isPending ? <Spinner size="sm" /> : <RefreshCw className="h-4 w-4" />}
      {!compact && <span>{refreshMutation.isPending ? "Syncing…" : "Sync accounts"}</span>}
    </button>
  );
}

const sidebarLinkClass = ({ isActive }: { isActive: boolean }) => cn(
  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium no-underline transition-colors",
  isActive ? "bg-white text-foreground shadow-sm ring-1 ring-black/5" : "text-muted-foreground hover:bg-black/5 hover:text-foreground"
);

function Sidebar() {
  const { logout } = useAuth();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-[#FAFAFA] px-3 py-5 lg:flex">
      <div className="px-3 pb-6 font-heading text-lg font-semibold text-foreground">Budgit</div>
      <nav className="flex flex-col gap-1" aria-label="Main">
        {useNavItems().map(({ to, label, icon: Icon, count, end }) => (
          <NavLink key={to} to={to} end={end} className={sidebarLinkClass}>
            <Icon className="h-4 w-4" />
            <span className="flex-1">{label}</span>
            {!!count && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-white tabular-nums">{count}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-1">
        <SyncButton />
        <NavLink to="/settings" className={sidebarLinkClass}>
          <Settings className="h-4 w-4" />
          Settings
        </NavLink>
        <button type="button" onClick={() => logout()} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-black/5 hover:text-foreground">
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </aside>
  );
}

function MobileBars() {
  const tabClass = ({ isActive }: { isActive: boolean }) => cn(
    "relative flex flex-1 flex-col items-center gap-0.5 py-2 text-xs no-underline",
    isActive ? "text-primary" : "text-muted-foreground"
  );
  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b bg-white/95 px-4 backdrop-blur lg:hidden">
        <span className="font-heading font-semibold text-foreground">Budgit</span>
        <SyncButton compact />
      </header>
      <nav aria-label="Main" className="safe-area-bottom fixed inset-x-0 bottom-0 z-30 flex border-t bg-white lg:hidden">
        {[...useNavItems(), { to: "/settings", label: "Settings", icon: Settings, count: 0, end: false }].map(({ to, label, icon: Icon, count, end }) => (
          <NavLink key={to} to={to} end={end} className={tabClass}>
            <Icon className="h-5 w-5" />
            {label}
            {!!count && <span className="absolute left-1/2 top-1 ml-2 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-white">{count}</span>}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

export default function App() {
  const { isAuthenticated } = useAuth();

  return (
    <React.StrictMode>
      <Toaster position="top-right" richColors closeButton />
      <Router>
        {isAuthenticated && <Sidebar />}
        {isAuthenticated && <MobileBars />}
        <main className={isAuthenticated ? "pb-20 lg:pb-0 lg:pl-60" : undefined}>
          <Suspense fallback={<div className="flex justify-center py-20"><Spinner size="md" /></div>}>
            <Routes>
              <Route path="/" element={<ProtectedRoute><SpendingPage /></ProtectedRoute>} />
              <Route path="/inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
              <Route path="/accounts" element={<ProtectedRoute><ConnectedAccountsPage stripePromise={stripePromise} /></ProtectedRoute>} />
              {/* Earlier screens, kept reachable while the prototype is evaluated */}
              <Route path="/review" element={<ProtectedRoute><LineItemsToReviewPage /></ProtectedRoute>} />
              <Route path="/events" element={<ProtectedRoute><EventsPage /></ProtectedRoute>} />
              <Route path="/events/:eventId" element={<ProtectedRoute><EventDetailPage /></ProtectedRoute>} />
              <Route path="/line_items" element={<ProtectedRoute><LineItemsPage /></ProtectedRoute>} />
              <Route path="/line_items/:lineItemId" element={<ProtectedRoute><LineItemDetailPage /></ProtectedRoute>} />
              <Route path="/connected_accounts" element={<ProtectedRoute><ConnectedAccountsPage stripePromise={stripePromise} /></ProtectedRoute>} />
              <Route path="/graphs" element={<ProtectedRoute><GraphsPage /></ProtectedRoute>} />
              <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
              <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
            </Routes>
          </Suspense>
        </main>
      </Router>
    </React.StrictMode>
  );
}
