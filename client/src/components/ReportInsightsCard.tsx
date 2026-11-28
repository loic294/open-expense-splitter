import { useMemo, useState } from "react";
import type { Group, Transaction } from "../types";
import { currencyLabel } from "../utils/spending";
import {
  buildReportInsights,
  emptyInsightFilters,
  INSIGHT_DIMENSIONS,
  type InsightDimension,
  type InsightSlice,
} from "../utils/reportInsights";

const COLORS = [
  "var(--color-primary)", "var(--color-secondary)", "var(--color-accent)",
  "var(--color-info)", "var(--color-success)", "var(--color-error)",
  "var(--color-warning)", "var(--color-neutral)",
];

function piePath(start: number, end: number) {
  const point = (angle: number) => {
    const radians = (angle - 90) * Math.PI / 180;
    return `${100 + 88 * Math.cos(radians)},${100 + 88 * Math.sin(radians)}`;
  };
  return `M100,100 L${point(start)} A88,88 0 ${end - start > 180 ? 1 : 0},1 ${point(end)} Z`;
}

function ExpensePie({
  title, slices, options, selected, currency, onToggle,
}: {
  title: string;
  slices: InsightSlice[];
  options: { id: string; label: string }[];
  selected: string[];
  currency: string;
  onToggle: (id: string) => void;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  let angle = 0;
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {slices.length > 0 ? (
        <svg viewBox="0 0 200 200" className="mx-auto my-3 w-48 max-w-full overflow-visible" role="group" aria-label={`${title} pie chart`}>
          {slices.map((slice) => {
            const start = angle;
            angle += slice.amount / total * 360;
            const props = {
              fill: COLORS[options.findIndex((option) => option.id === slice.id) % COLORS.length],
              stroke: "var(--color-base-100)",
              strokeWidth: 2,
              role: "button",
              tabIndex: 0,
              "aria-label": `${slice.label}: ${currencyLabel(slice.amount, currency)}, ${(slice.amount / total * 100).toFixed(1)}%`,
              "aria-pressed": selected.includes(slice.id),
              className: "cursor-pointer hover:opacity-80 focus:outline-2 focus:outline-offset-2 focus:outline-base-content",
              onClick: () => onToggle(slice.id),
              onKeyDown: (event: React.KeyboardEvent<SVGElement>) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onToggle(slice.id);
                }
              },
            };
            const tooltip = <title>{props["aria-label"]}</title>;
            return slices.length === 1
              ? <circle key={slice.id} cx="100" cy="100" r="88" {...props}>{tooltip}</circle>
              : <path key={slice.id} d={piePath(start, angle)} {...props}>{tooltip}</path>;
          })}
        </svg>
      ) : (
        <p className="flex h-48 items-center justify-center text-sm text-base-content/70">
          No matching expenses
        </p>
      )}
      <fieldset className="fieldset gap-1">
        <legend className="sr-only">Filter by {title}</legend>
        {options.map((option, index) => {
          const amount = slices.find((slice) => slice.id === option.id)?.amount ?? 0;
          return (
            <label key={option.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1 hover:bg-base-200">
              <input type="checkbox" className="checkbox checkbox-sm" checked={selected.includes(option.id)} onChange={() => onToggle(option.id)} aria-label={`${title}: ${option.label}`} />
              <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm border border-base-content/20" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
              <span className="min-w-0 flex-1 break-words text-sm">{option.label}</span>
              <span className="shrink-0 text-right text-xs tabular-nums">
                {currencyLabel(amount, currency)}
                <span className="block text-base-content/70">{total ? (amount / total * 100).toFixed(1) : "0.0"}%</span>
              </span>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}

export default function ReportInsightsCard({
  group, transactions, displayAmounts, currency, pending, error, onRetry,
}: {
  group: Group;
  transactions: Transaction[];
  displayAmounts: Record<string, number>;
  currency: string;
  pending: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const [filters, setFilters] = useState(emptyInsightFilters);
  const report = useMemo(() => buildReportInsights(
    group.members, transactions, (transaction) => displayAmounts[transaction.id], filters,
  ), [group.members, transactions, displayAmounts, filters]);
  const toggle = (dimension: InsightDimension, id: string) => setFilters((previous) => ({
    ...previous,
    [dimension]: previous[dimension].includes(id)
      ? previous[dimension].filter((value) => value !== id)
      : [...previous[dimension], id],
  }));
  const hasFilters = INSIGHT_DIMENSIONS.some(({ id }) => filters[id].length > 0);
  return (
    <section aria-labelledby="report-insights-heading" className="card card-border rounded-md bg-base-100 w-full shadow-sm">
      <div className="card-body gap-3 p-3 md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="report-insights-heading" className="card-title text-base">Report insights</h2>
          {!pending && !error && <span className="badge badge-primary">Total: {currencyLabel(report.total, currency)}</span>}
        </div>
        <p className="text-sm text-base-content/70">
          Select slices or checkboxes to filter all charts. Selections within a chart match any option; filters across charts combine.
          Split-share filters include whole expenses shared with those members. Multi-tag expenses are divided equally across their tags. Reimbursements are excluded.
        </p>
        {error ? (
          <div role="alert" className="alert alert-error alert-soft">
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={onRetry}>Retry currency loading</button>
          </div>
        ) : pending ? (
          <p role="status" className="flex items-center gap-2 text-sm"><span className="loading loading-spinner loading-sm" aria-hidden="true" />Loading report currency amounts...</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-base-content/70">{report.count} of {report.expenseCount} expenses</p>
              <button type="button" className="btn btn-sm btn-ghost" disabled={!hasFilters} onClick={() => setFilters(emptyInsightFilters())}>Clear filters</button>
            </div>
            {report.expenseCount === 0 ? (
              <p className="py-6 text-center text-sm text-base-content/70">Add an expense to see report insights.</p>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
                {INSIGHT_DIMENSIONS.map(({ id, label }) => (
                  <ExpensePie key={id} title={label} slices={report.charts[id]} options={report.options[id]} selected={filters[id]} currency={currency} onToggle={(key) => toggle(id, key)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
