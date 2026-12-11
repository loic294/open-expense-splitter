import { useEffect, useState } from "react";
import { useOffline } from "../offline/context";
import { readLocalData } from "../offline/store";

export default function OfflineStatus() {
  const { client, data, online, error, clearError, install, clearInstall, offlineReady, needRefresh, updateServiceWorker } = useOffline();
  const signIn = () => window.location.assign(
    `/login?returnTo=${encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`)}`,
  );
  const [actionError, setActionError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => setActionError(undefined), [data?.updatedAt]);
  const queue = data?.queue || [];
  const failed = queue[0]?.error ? queue[0] : undefined;
  const statusError = actionError || error || data?.syncError;
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(undefined);
    clearError();
    try {
      await action();
    } catch (error) {
      console.error("[offline] User action failed", error);
      setActionError(error instanceof Error ? error.message : "Unable to sync. Retry when connected.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Offline and sync status" className="border-b border-base-300 bg-base-100 px-3 py-2 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-sm">
          {!online ? "Offline" : failed ? "Sync paused" : queue.length ? "Changes saved on this device" : "Connected"}
          {queue.length ? ` · ${queue.length} pending change${queue.length === 1 ? "" : "s"}` : offlineReady && data?.updatedAt ? " · Ready for offline use" : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {install && (
            <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => {
              await install.prompt();
              await install.userChoice;
              clearInstall();
            })}>Install app</button>
          )}
          {needRefresh && (
            <button className="btn btn-sm" disabled={busy || queue.length > 0} onClick={() => run(async () => {
              if (client && (await readLocalData(client.account)).queue.length) {
                throw new Error("Sync or discard pending changes before updating the app.");
              }
              await updateServiceWorker(true);
            })}>
              {queue.length ? "Sync before updating app" : "Update app"}
            </button>
          )}
          {online && client && (
            <button className="btn btn-sm" disabled={busy || !!failed} onClick={() => run(async () => {
              await client.sync();
            })}>{busy ? "Syncing..." : "Sync now"}</button>
          )}
        </div>
      </div>
      {!online && <p className="mt-1 text-sm">Expenses, profile, group details, and settings are saved locally. Invitations and membership changes need internet.</p>}
      {statusError && <p role="alert" className="mt-2 text-sm text-error">{statusError}</p>}
      {statusError?.toLowerCase().includes("sign in") && online && !failed && (
        <button className="btn btn-sm mt-2" onClick={signIn}>Sign in again</button>
      )}
      {failed && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-sm"><strong>{failed.label}</strong>: {failed.error}. Your changes remain saved on this device.</p>
          {failed.conflict && (
            <>
              <details>
                <summary className="cursor-pointer text-sm font-medium">Compare changes before choosing</summary>
                <div className="mt-2 grid gap-3 md:grid-cols-3">
                  {[["Before editing", failed.base], ["On the server", failed.server], ["On this device", failed.value]].map(([label, value]) => (
                    <div key={String(label)} className="min-w-0">
                      <h3 className="text-sm font-semibold">{String(label)}</h3>
                      <pre className="mt-1 max-h-64 overflow-auto rounded border border-base-300 p-2 text-xs">{value ? JSON.stringify(value, null, 2) : "Deleted / not created"}</pre>
                    </div>
                  ))}
                </div>
              </details>
              <p className="text-sm">Keep local overwrites the server version. Use server discards all pending edits to this item.</p>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {failed.conflict ? (
              <>
                <button className="btn btn-sm btn-primary" disabled={busy || !online} onClick={() => run(() => client!.resolve(failed.id, "local"))}>Keep local changes</button>
                <button className="btn btn-sm" disabled={busy} onClick={() => run(() => client!.resolve(failed.id, "server"))}>Use server version</button>
              </>
            ) : (
              <>
                <button className="btn btn-sm" disabled={busy || !online} onClick={() => run(() => client!.resolve(failed.id, "retry"))}>Retry sync</button>
                <button className="btn btn-sm" onClick={signIn}>Sign in again</button>
                <button className="btn btn-sm" disabled={busy} onClick={() => {
                  if (window.confirm("Discard all pending edits to this item? This cannot be undone.")) {
                    void run(() => client!.resolve(failed.id, "server"));
                  }
                }}>Discard local edits</button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
