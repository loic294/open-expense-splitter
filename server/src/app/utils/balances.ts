import type { Spending } from "../db/spendings";

// Keep original currencies separate: converting without a dated exchange rate would misstate debt.
export function balancesByCurrency(memberIds: string[], expenses: Spending[]) {
  const currencies = [...new Set(expenses.map((expense) => expense.currency))].sort();
  const round = (value: number) => Math.round(value * 100) / 100;
  return currencies.map((currency) => {
    const balances = new Map(memberIds.map((memberId) => [memberId, { memberId, paid: 0, owed: 0, net: 0 }]));
    let totalExpenses = 0;
    for (const expense of expenses.filter((item) => item.currency === currency)) {
      const amount = Number(expense.amount);
      if (!Number.isFinite(amount)) throw new Error("Expense amount is not finite");
      const included = expense.split_data?.includedMemberIds?.filter((id) => balances.has(id)) || [];
      const split = included.length ? included : memberIds;
      const values = expense.split_data?.values || {};
      if (amount < 0) {
        const recipient = included.find((id) => id !== expense.paid_by_id);
        if (included.length === 2 && included.includes(expense.paid_by_id) &&
            recipient && (values[expense.paid_by_id] || 0) > 0 && (values[recipient] || 0) <= 0) {
          const payer = balances.get(expense.paid_by_id);
          if (payer) payer.paid += Math.abs(amount);
          balances.get(recipient)!.owed += Math.abs(amount);
        }
        continue;
      }
      totalExpenses += amount;
      const payer = balances.get(expense.paid_by_id);
      if (payer) payer.paid += amount;
      let weights = split.map((id) => expense.split_type === "equal" ? 1 : Math.max(0, values[id] || 0));
      if (!weights.some((value) => value > 0)) weights = split.map(() => 1);
      const totalWeight = weights.reduce((sum, value) => sum + value, 0);
      split.forEach((id, index) => { balances.get(id)!.owed += amount * weights[index] / totalWeight; });
    }
    return {
      currency, totalExpenses: round(totalExpenses),
      balances: [...balances.values()].map((balance) => ({
        ...balance, paid: round(balance.paid), owed: round(balance.owed), net: round(balance.paid - balance.owed),
      })),
    };
  });
}
