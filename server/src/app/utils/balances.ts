import type { Spending } from "../db/spendings";
import { buildGroupExpenseSummary } from "./expenseSummary";

// Keep original currencies separate: converting without a dated exchange rate would misstate debt.
export function balancesByCurrency(memberIds: string[], expenses: Spending[]) {
  const currencies = [...new Set(expenses.map((expense) => expense.currency))].sort();
  return currencies.map((currency) => {
    const transactions = expenses.filter((expense) => expense.currency === currency).map((expense) => ({
      amount: expense.amount,
      paidById: expense.paid_by_id || memberIds[0] || "",
      splitType: expense.split_type || "equal",
      splitData: { includedMemberIds: expense.split_data?.includedMemberIds || [], values: expense.split_data?.values || {} },
    }));
    return {
      currency,
      ...buildGroupExpenseSummary(memberIds.map((id) => ({ id })), transactions, (transaction) => {
        if (!Number.isFinite(transaction.amount)) throw new Error("Expense amount is not finite");
        return transaction.amount;
      }),
    };
  });
}
