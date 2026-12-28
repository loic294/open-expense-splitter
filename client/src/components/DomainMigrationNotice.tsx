import { useLocation } from "react-router-dom";
import { useOffline } from "../offline/context";

export default function DomainMigrationNotice() {
  const { pathname, search, hash } = useLocation();
  const { authenticated, online, data } = useOffline();
  const canonical = import.meta.env.VITE_CANONICAL_APP_URL;
  if (!canonical || window.location.hostname !== "open-expense-splitter.loicba.me") return null;
  const destination = new URL(canonical);
  if (destination.origin === window.location.origin) return null;
  destination.pathname = pathname === "/home" ? "/" : pathname;
  destination.search = search;
  destination.hash = hash;
  const pending = data?.queue.length;
  const canContinue = online && (!authenticated || (pending === 0 && !data?.syncError));

  return (
    <aside aria-label="New app address" className="border-b border-warning/40 bg-warning/15 px-4 py-4">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl space-y-1 text-sm">
          <p className="font-semibold">Open Expense Splitter has a new home.</p>
          <p>
            The app is moving to app.openexpensesplitter.com. Your account and synced expenses stay the same.
            Sign in here and sync changes on every old device and account before moving. Offline data does not transfer between addresses.
          </p>
          {authenticated && (pending === undefined || pending > 0 || data?.syncError) && (
            <p role="status" className="font-medium">Finish syncing here before opening the new app. Resolve any sync errors first.</p>
          )}
          <p className="text-xs">You may need to sign in again and reinstall the PWA at the new address. This old address stays available for syncing.</p>
        </div>
        {canContinue ? (
          <a className="btn btn-primary btn-sm min-h-11" href={destination.href}>Open the new app</a>
        ) : (
          <button type="button" className="btn btn-primary btn-sm min-h-11" disabled>Sync online before moving</button>
        )}
      </div>
    </aside>
  );
}
