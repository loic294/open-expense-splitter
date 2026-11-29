import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useApiCall } from "../api";
import { useNavbarActionsTarget } from "../context/NavbarActionsContext";
import ReportInsightsCard from "./ReportInsightsCard";
import type { Group, GroupMember, Transaction } from "../types";
import {
  buildGroupExpenseSummary,
  currencyLabel,
  exchangeRateCacheKey,
  getDateInputValue,
  memberName,
  normalizeCurrency,
  normalizeSupportedCurrencies,
  SUPPORTED_CURRENCIES,
  createReimbursementSplitData,
  normalizeTransaction,
} from "../utils/spending";

function memberInitial(member: GroupMember) {
  const label = memberName(member).trim();
  return label ? label[0].toUpperCase() : "U";
}

function MemberIdentity({ member }: { member: GroupMember }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="avatar">
        <span className="w-6 rounded-full bg-base-200 text-[10px] font-medium text-base-content/70 flex items-center justify-center overflow-hidden">
          {member.picture ? (
            <img src={member.picture} alt="" aria-hidden="true" />
          ) : (
            memberInitial(member)
          )}
        </span>
      </span>
      <span>{memberName(member)}</span>
    </span>
  );
}

interface Props {
  group: Group;
  transactions: Transaction[];
  onReimbursementRecorded: (transaction: Transaction) => void;
}

export default function GroupSummaryCard({
  group,
  transactions,
  onReimbursementRecorded,
}: Props) {
  const apiCall = useApiCall();
  const navbarTarget = useNavbarActionsTarget();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("summary");
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [exchangeRateError, setExchangeRateError] = useState<string | null>(null);
  const [currencyRetry, setCurrencyRetry] = useState(0);
  const [displayCurrency, setDisplayCurrency] = useState("USD");
  const [supportedCurrencies, setSupportedCurrencies] = useState<string[]>([
    ...SUPPORTED_CURRENCIES,
  ]);
  const [loadingCurrencyPreference, setLoadingCurrencyPreference] =
    useState(true);
  const [savingCurrencyPreference, setSavingCurrencyPreference] =
    useState(false);
  const [resolvingRates, setResolvingRates] = useState(false);
  const [exchangeRateCache, setExchangeRateCache] = useState<
    Record<string, number>
  >({});

  // Load currency preference for this group
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoadingCurrencyPreference(true);
        setCurrencyError(null);
        const response = await apiCall(
          `/api/groups/${group.id}/currency-preference`,
        );
        if (cancelled) return;
        setDisplayCurrency(normalizeCurrency(response.currency));
        const next = normalizeSupportedCurrencies(response.supportedCurrencies);
        if (next.length > 0) setSupportedCurrencies(next);
      } catch (error) {
        console.error("Failed to fetch currency preference:", error);
        if (!cancelled) setCurrencyError("Could not load the group display currency. Retry to view the report.");
      } finally {
        if (!cancelled) setLoadingCurrencyPreference(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [group.id, apiCall, currencyRetry]);

  // Resolve missing exchange rates
  useEffect(() => {
    if (transactions.length === 0 || loadingCurrencyPreference) return;
    const missingByBase = new Map<string, Set<string>>();
    transactions.forEach((t) => {
      const src = normalizeCurrency(t.currency);
      if (src === displayCurrency) return;
      const date = getDateInputValue(t.transactionDate);
      const key = exchangeRateCacheKey(date, src, displayCurrency);
      if (exchangeRateCache[key]) return;
      const existing = missingByBase.get(src) || new Set<string>();
      existing.add(date);
      missingByBase.set(src, existing);
    });
    if (missingByBase.size === 0) return;

    let cancelled = false;
    const resolve = async () => {
      try {
        setResolvingRates(true);
        setExchangeRateError(null);
        const responses = await Promise.all(
          Array.from(missingByBase.entries()).map(([base, dates]) =>
            apiCall("/api/exchange-rates/resolve", {
              method: "POST",
              body: JSON.stringify({
                baseCurrency: base,
                targetCurrency: displayCurrency,
                dates: Array.from(dates),
              }),
            }),
          ),
        );
        if (cancelled) return;
        const nextRates: Record<string, number> = {};
        responses.forEach((r) => {
          const base = normalizeCurrency(r.baseCurrency);
          const target = normalizeCurrency(r.targetCurrency);
          const next = normalizeSupportedCurrencies(r.supportedCurrencies);
          if (next.length > 0) setSupportedCurrencies(next);
          const ratesByDate =
            r.ratesByDate && typeof r.ratesByDate === "object"
              ? (r.ratesByDate as Record<string, number>)
              : {};
          Object.entries(ratesByDate).forEach(([date, rate]) => {
            if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
              nextRates[exchangeRateCacheKey(date, base, target)] = rate;
            }
          });
        });
        missingByBase.forEach((dates, base) => {
          dates.forEach((date) => {
            if (!nextRates[exchangeRateCacheKey(date, base, displayCurrency)]) {
              throw new Error("Exchange-rate response is missing a requested conversion.");
            }
          });
        });
        if (Object.keys(nextRates).length > 0) {
          setExchangeRateCache((prev) => ({ ...prev, ...nextRates }));
        }
      } catch (error) {
        console.error("Failed to resolve exchange rates:", error);
        if (!cancelled) setExchangeRateError("Could not convert all expenses to the display currency. Retry to view the report.");
      } finally {
        if (!cancelled) setResolvingRates(false);
      }
    };
    resolve();
    return () => {
      cancelled = true;
    };
  }, [group.id, transactions, displayCurrency, exchangeRateCache, apiCall, loadingCurrencyPreference, currencyRetry]);

  const displayAmounts = useMemo(() => {
    const out: Record<string, number> = {};
    transactions.forEach((t) => {
      const amount = Number(t.amount || 0);
      const src = normalizeCurrency(t.currency);
      if (src === displayCurrency) {
        out[t.id] = amount;
        return;
      }
      const date = getDateInputValue(t.transactionDate);
      const rate =
        exchangeRateCache[exchangeRateCacheKey(date, src, displayCurrency)];
      out[t.id] =
        typeof rate === "number" && Number.isFinite(rate) && rate > 0
          ? amount * rate
          : amount;
    });
    return out;
  }, [transactions, displayCurrency, exchangeRateCache]);

  const reportAmounts = useMemo(() => Object.fromEntries(
    transactions.flatMap((transaction) => {
      const source = normalizeCurrency(transaction.currency);
      if (source === displayCurrency) return [[transaction.id, transaction.amount]];
      const rate = exchangeRateCache[exchangeRateCacheKey(
        getDateInputValue(transaction.transactionDate), source, displayCurrency,
      )];
      return Number.isFinite(rate) && rate > 0 ? [[transaction.id, transaction.amount * rate]] : [];
    }),
  ), [transactions, displayCurrency, exchangeRateCache]);
  const reportPending = loadingCurrencyPreference || savingCurrencyPreference ||
    transactions.some((transaction) => transaction.amount > 0 && reportAmounts[transaction.id] === undefined);

  const summary = useMemo(
    () =>
      buildGroupExpenseSummary(
        group.members,
        transactions,
        (t) => displayAmounts[t.id] ?? Number(t.amount || 0),
      ),
    [group.members, transactions, displayAmounts],
  );

  const memberById = useMemo(
    () => new Map(group.members.map((m) => [m.id, m])),
    [group.members],
  );

  const updateDisplayCurrency = async (next: string) => {
    const currency = normalizeCurrency(next);
    setDisplayCurrency(currency);
    try {
      setCurrencyError(null);
      setSavingCurrencyPreference(true);
      const response = await apiCall(
        `/api/batches/${group.id}/currency-preference`,
        { method: "PUT", body: JSON.stringify({ currency }) },
      );
      setDisplayCurrency(normalizeCurrency(response.currency));
      const supported = normalizeSupportedCurrencies(
        response.supportedCurrencies,
      );
      if (supported.length > 0) setSupportedCurrencies(supported);
    } catch (error) {
      console.error("Failed to update currency preference:", error);
      setCurrencyError("Could not save the display currency. Retry currency loading to restore the saved preference.");
    } finally {
      setSavingCurrencyPreference(false);
    }
  };

  const recordReimbursement = async (
    fromMemberId: string,
    toMemberId: string,
    amount: number,
  ) => {
    const memberIds = group.members.map((m) => m.id);
    const t: Transaction = {
      id: `draft_${Date.now()}`,
      batchId: group.id,
      amount: -amount,
      currency: displayCurrency,
      name: "Reimbursement",
      description: "",
      transactionDate: getDateInputValue(),
      category: "",
      tags: "",
      paidById: fromMemberId,
      splitType: "percent",
      splitData: createReimbursementSplitData(
        memberIds,
        fromMemberId,
        toMemberId,
      ),
    };
    try {
      const response = await apiCall("/api/spendings", {
        method: "POST",
        body: JSON.stringify({
          batchId: t.batchId,
          amount: t.amount,
          currency: t.currency,
          name: t.name,
          description: t.description,
          transactionDate: t.transactionDate,
          category: t.category,
          tags: t.tags,
          paidById: t.paidById,
          splitType: t.splitType,
          splitData: t.splitData,
        }),
      });
      if (response.spending) {
        onReimbursementRecorded(normalizeTransaction(response.spending, group));
      }
    } catch (error) {
      console.error("[reimbursement] failed", error);
    }
  };

  return (
    <>
      {navbarTarget &&
        createPortal(
          <div className="flex items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="text-xs text-base-content/60"
            >
              {resolvingRates ? "Loading FX rates…" : ""}
            </span>
            <select
              className="select min-h-11 md:min-h-6 md:select-xs"
              value={displayCurrency}
              disabled={loadingCurrencyPreference || savingCurrencyPreference}
              onChange={(e) => updateDisplayCurrency(e.target.value)}
              aria-label="Display currency"
            >
              {supportedCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>,
          navbarTarget,
        )}
      <div className="flex items-center justify-between gap-2">
        <div role="tablist" aria-label="Group overview" className="tabs tabs-border min-w-0">
          {[
            { id: "summary", label: "Group summary" },
            { id: "insights", label: "Report insights" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`group-${tab.id}-tab`}
              aria-controls={`group-${tab.id}-panel`}
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              className={`tab min-h-11 min-w-0 whitespace-normal px-2 sm:px-4 ${activeTab === tab.id ? "tab-active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  const next = event.key === "Home" ? "summary"
                    : event.key === "End" ? "insights"
                    : activeTab === "summary" ? "insights" : "summary";
                  setActiveTab(next);
                  document.getElementById(`group-${next}-tab`)?.focus();
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {group.canEdit && (
          <button
            type="button"
            className="btn btn-sm shrink-0 px-2 sm:px-3"
            onClick={() => navigate(`/groups/${group.id}/edit`)}
          >
            Group settings
          </button>
        )}
      </div>
      <div role="tabpanel" id="group-insights-panel" aria-labelledby="group-insights-tab" hidden={activeTab !== "insights"}>
        <ReportInsightsCard
          key={group.id}
          group={group}
          transactions={transactions}
          displayAmounts={reportAmounts}
          currency={displayCurrency}
          pending={reportPending}
          error={currencyError || (reportPending ? exchangeRateError : null)}
          onRetry={() => setCurrencyRetry((previous) => previous + 1)}
        />
      </div>
      <div role="tabpanel" id="group-summary-panel" aria-labelledby="group-summary-tab" hidden={activeTab !== "summary"}>
      <section
        aria-labelledby="group-summary-heading"
        className="card card-border rounded-md bg-base-100 w-full shadow-sm"
      >
        <div className="card-body gap-3 p-3 md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="group-summary-heading" className="card-title text-base">
              Group summary
            </h2>
            <span className="badge badge-primary">
              Total: {currencyLabel(summary.totalExpenses, displayCurrency)}
            </span>
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {group.members.map((member) => {
              const balance = summary.balances.find(
                (b) => b.memberId === member.id,
              );
              const net = balance?.net ?? 0;
              const tone =
                net > 0.01
                  ? "text-success"
                  : net < -0.01
                    ? "text-warning"
                    : "text-base-content/70";
              return (
                <div
                  key={member.id}
                  className="rounded-md border border-base-300 p-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 break-words">
                    <MemberIdentity member={member} />
                    <span className={`${tone} text-sm font-medium`}>
                      {net > 0.01
                        ? `is owed ${currencyLabel(net, displayCurrency)}`
                        : net < -0.01
                          ? `owes ${currencyLabel(Math.abs(net), displayCurrency)}`
                          : "settled"}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-base-content/70">
                    Spent: {currencyLabel(balance?.paid ?? 0, displayCurrency)}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-md border border-base-300 p-3">
            <h3 className="text-sm font-semibold">Optimized reimbursements</h3>
            <p className="text-xs text-base-content/70 mt-1">
              {group.members.length > 2
                ? "Reimbursements are minimized to reduce the number of payments."
                : "Reimbursement suggestion based on current balances."}
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {summary.settlements.length > 0 ? (
                summary.settlements.map((step, i) => {
                  const from = memberById.get(step.fromMemberId);
                  const to = memberById.get(step.toMemberId);
                  return (
                    <div
                      key={`${step.fromMemberId}-${step.toMemberId}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {from ? (
                          <MemberIdentity member={from} />
                        ) : (
                          <span>Unknown</span>
                        )}
                        <span className="text-base-content/70">pays</span>
                        <span className="font-semibold">
                          {currencyLabel(step.amount, displayCurrency)}
                        </span>
                        <span className="text-base-content/70">to</span>
                        {to ? (
                          <MemberIdentity member={to} />
                        ) : (
                          <span>Unknown</span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() =>
                          recordReimbursement(
                            step.fromMemberId,
                            step.toMemberId,
                            step.amount,
                          )
                        }
                      >
                        Record
                      </button>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-base-content/70">
                  Everyone is settled. No reimbursements needed.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
      </div>
    </>
  );
}
