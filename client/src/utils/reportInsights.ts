import type { GroupMember, Transaction } from "../types";
import { splitWeights } from "../../../server/src/app/utils/expenseSummary";
import { memberName } from "./spending";
import { parseTags } from "./tags";

export type InsightDimension = "paidBy" | "amountPaid" | "category" | "tags";
export type InsightFilters = Record<InsightDimension, string[]>;
export interface InsightSlice {
  id: string;
  label: string;
  amount: number;
}

export const INSIGHT_DIMENSIONS: { id: InsightDimension; label: string }[] = [
  { id: "paidBy", label: "Paid by" },
  { id: "amountPaid", label: "Amount paid (split share)" },
  { id: "category", label: "Category" },
  { id: "tags", label: "Tags" },
];

export function emptyInsightFilters(): InsightFilters {
  return { paidBy: [], amountPaid: [], category: [], tags: [] };
}

export function buildReportInsights(
  members: GroupMember[],
  transactions: Transaction[],
  toDisplayAmount: (transaction: Transaction) => number,
  filters: InsightFilters = emptyInsightFilters(),
) {
  const memberIds = members.map((member) => member.id);
  const memberSet = new Set(memberIds);
  const memberLabels = new Map(members.map((member) => [member.id, memberName(member)]));
  const expenses = transactions.flatMap((transaction) => {
    const amount = toDisplayAmount(transaction);
    if (transaction.amount <= 0 || !Number.isFinite(amount) || amount <= 0) return [];
    const included = [...new Set(transaction.splitData.includedMemberIds)]
      .filter((id) => memberSet.has(id));
    const weights = splitWeights(transaction, included.length ? included : memberIds);
    const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0);
    const shares = Object.entries(weights)
      .filter(([, weight]) => weight > 0)
      .map(([id, weight]) => ({ id, amount: amount * weight / totalWeight }));
    const tags = [...new Set(parseTags(transaction.tags))];
    return [{
      amount,
      shares,
      keys: {
        paidBy: [transaction.paidById],
        amountPaid: shares.map((share) => share.id),
        category: [transaction.category.trim()],
        tags: tags.length ? tags : [""],
      },
    }];
  });
  const label = (dimension: InsightDimension, id: string) =>
    dimension === "paidBy" || dimension === "amountPaid"
      ? memberLabels.get(id) ?? "Unknown member"
      : id || (dimension === "category" ? "Uncategorized" : "Untagged");
  const options = Object.fromEntries(INSIGHT_DIMENSIONS.map(({ id }) => [
    id,
    [...new Set(expenses.flatMap((expense) => expense.keys[id]))]
      .map((key) => ({ id: key, label: label(id, key) }))
      .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)),
  ])) as Record<InsightDimension, { id: string; label: string }[]>;
  const filtered = expenses.filter((expense) =>
    INSIGHT_DIMENSIONS.every(({ id }) =>
      filters[id].length === 0 || expense.keys[id].some((key) => filters[id].includes(key)),
    ),
  );
  const charts = Object.fromEntries(INSIGHT_DIMENSIONS.map(({ id }) => {
    const totals = new Map<string, number>();
    filtered.forEach((expense) => {
      const contributions = id === "amountPaid"
        ? expense.shares
        : expense.keys[id].map((key) => ({
          id: key,
          amount: expense.amount / expense.keys[id].length,
        }));
      contributions.forEach((slice) =>
        totals.set(slice.id, (totals.get(slice.id) ?? 0) + slice.amount),
      );
    });
    return [id, options[id].filter((option) => (totals.get(option.id) ?? 0) > 0)
      .map((option) => ({ ...option, amount: totals.get(option.id)! }))];
  })) as Record<InsightDimension, InsightSlice[]>;
  return {
    options,
    charts,
    total: filtered.reduce((sum, expense) => sum + expense.amount, 0),
    count: filtered.length,
    expenseCount: expenses.length,
  };
}
