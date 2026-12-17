import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "./currency";
import { splitValidationError } from "./splitValidation";

export const entityId = z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/);
export const expenseFields = {
  amount: z.number().finite(),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(5000).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}(?:T.*)?$/).refine((date) =>
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date.slice(0, 10), "Invalid date"),
  category: z.string().max(200).optional(),
  tags: z.string().max(2000).optional(),
  paidById: entityId,
  splitType: z.enum(["equal", "amount", "percent"]).optional(),
  splitData: z.object({
    includedMemberIds: z.array(entityId).min(1).max(200),
    values: z.record(z.number().finite().nonnegative()),
  }).nullable().optional(),
};

export function delegatedExpenseError(body: unknown, memberIds: string[]): string | undefined {
  const result = z.object(expenseFields).safeParse(body);
  if (!result.success) return result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  const expense = result.data;
  const splitError = splitValidationError(expense.amount, expense.splitType || "equal", expense.splitData, memberIds);
  if (splitError) return splitError;
  if (!memberIds.includes(expense.paidById)) return "paidById must identify a member of this group";
  const split = expense.splitData;
  if (split && (new Set(split.includedMemberIds).size !== split.includedMemberIds.length ||
      split.includedMemberIds.some((id) => !memberIds.includes(id)) ||
      Object.keys(split.values).some((id) => !memberIds.includes(id)))) {
    return "Split member IDs must be unique and belong to this group";
  }
  if (expense.splitType === "percent" || expense.splitType === "amount") {
    if (!split) return "A weighted split requires splitData";
    const total = split.includedMemberIds.reduce((sum, id) => sum + (split.values[id] || 0), 0);
    const expected = expense.splitType === "percent" ? 100 : Math.abs(expense.amount);
    if (Math.abs(total - expected) > 0.01) return "Split values must sum to 100 percent or the absolute expense amount";
  }
  if (expense.amount < 0 && (!split || split.includedMemberIds.length !== 2 ||
      !split.includedMemberIds.includes(expense.paidById) || !(split.values[expense.paidById] > 0) ||
      split.includedMemberIds.some((id) => id !== expense.paidById && (split.values[id] || 0) > 0))) {
    return "A negative expense must be a reimbursement: two members, with all split weight assigned to the payer";
  }
  return undefined;
}
