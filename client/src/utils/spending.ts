import type {
  Group,
  GroupMember,
  SplitData,
  Transaction,
} from "../types";
import { allocateSplitValues } from "../../../server/src/app/utils/splitValidation";
export { allocateSplitValues, splitValidationError } from "../../../server/src/app/utils/splitValidation";
export { buildGroupExpenseSummary } from "../../../server/src/app/utils/expenseSummary";

export const SUPPORTED_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "CHF",
  "JPY",
  "CNY",
  "INR",
  "BRL",
  "MXN",
] as const;

export function normalizeCurrency(raw?: string): string {
  const value = (raw || "").trim().toUpperCase();
  return SUPPORTED_CURRENCIES.includes(
    value as (typeof SUPPORTED_CURRENCIES)[number],
  )
    ? value
    : "USD";
}

export function normalizeSupportedCurrencies(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const normalized = raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => normalizeCurrency(item));
  return Array.from(new Set(normalized));
}

export function roundCurrency(value: number) {
  return Math.round(value * 100) / 100;
}

export function currencyLabel(value: number, currency: string): string {
  const c = normalizeCurrency(currency);
  const formatted = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: c,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return c === "USD" ? `USD ${formatted}` : formatted;
}

export function exchangeRateCacheKey(
  date: string,
  baseCurrency: string,
  targetCurrency: string,
): string {
  return `${date}|${normalizeCurrency(baseCurrency)}|${normalizeCurrency(targetCurrency)}`;
}

export function createReimbursementSplitData(
  memberIds: string[],
  payerId: string,
  recipientId: string,
): SplitData {
  return {
    includedMemberIds: [payerId, recipientId],
    values: Object.fromEntries(
      memberIds.map((id) => [id, id === payerId ? 100 : 0]),
    ),
  };
}

export function getDateInputValue(value?: string) {
  if (!value) {
    return new Date().toISOString().slice(0, 10);
  }

  return value.includes("T") ? value.slice(0, 10) : value;
}

export function createDefaultSplitData(memberIds: string[]): SplitData {
  return {
    includedMemberIds: memberIds,
    values: Object.fromEntries(memberIds.map((id) => [id, 0])),
  };
}

export function normalizeTransaction(
  raw: any,
  group: Group | null,
): Transaction {
  const memberIds = group?.members.map((member) => member.id) || [];
  const splitData = raw.split_data || createDefaultSplitData(memberIds);

  return {
    id: raw.id,
    batchId: raw.batch_id,
    amount: Number(raw.amount || 0),
    currency: normalizeCurrency(raw.currency),
    name: raw.name || raw.description || "",
    description: raw.details || "",
    transactionDate: getDateInputValue(raw.transaction_date || raw.date),
    category: raw.category || "",
    tags: raw.tags || "",
    paidById: raw.paid_by_id || memberIds[0] || "",
    splitType: raw.split_type || "equal",
    splitData: {
      includedMemberIds:
        splitData.includedMemberIds?.length > 0
          ? splitData.includedMemberIds
          : memberIds,
      values: splitData.values || {},
    },
  };
}

export function splitLabel(transaction: Transaction, members: GroupMember[]) {
  const includedIds =
    transaction.splitData.includedMemberIds.length > 0
      ? transaction.splitData.includedMemberIds
      : members.map((member) => member.id);

  const memberById = new Map(members.map((member) => [member.id, member]));

  if (transaction.splitType === "percent") {
    return includedIds
      .map((memberId) => {
        const value = Number(transaction.splitData.values[memberId] ?? 0);
        const member = memberById.get(memberId);
        const label = member ? memberName(member) : memberId;
        return `${label} ${value}%`;
      })
      .join("; ");
  }

  if (transaction.splitType === "amount") {
    return includedIds
      .map((memberId) => {
        const value = Number(transaction.splitData.values[memberId] ?? 0);
        const member = memberById.get(memberId);
        const label = member ? memberName(member) : memberId;
        return `${label} ${value.toFixed(2)}`;
      })
      .join("; ");
  }

  const includedCount = includedIds.length;
  if (includedCount <= 0) {
    return "Equal";
  }

  const shares = allocateSplitValues(includedIds, 100);
  return includedIds
    .map((memberId) => {
      const member = memberById.get(memberId);
      const label = member ? memberName(member) : memberId;
      return `${label} ${shares[memberId].toFixed(2)}%`;
    })
    .join("; ");
}

export function memberName(member: GroupMember) {
  return (
    member.name || member.email || member.temporary_email || "Temporary member"
  );
}
