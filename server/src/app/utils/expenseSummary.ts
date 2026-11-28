type SummaryTransaction = {
  amount: number;
  paidById: string;
  splitType: string;
  splitData: { includedMemberIds: string[]; values: Record<string, number> };
};

type MemberBalance = { memberId: string; paid: number; owed: number; net: number };
const roundCurrency = (value: number) => Math.round(value * 100) / 100;

export function splitWeights(transaction: SummaryTransaction, includedMemberIds: string[]): Record<string, number> {
  const weights: Record<string, number> = {};
  if (transaction.splitType === "equal") {
    includedMemberIds.forEach((id) => { weights[id] = 1; });
    return weights;
  }
  includedMemberIds.forEach((id) => {
    const raw = transaction.splitData.values[id] ?? 0;
    weights[id] = raw > 0 ? raw : 0;
  });
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  if (total <= 0) includedMemberIds.forEach((id) => { weights[id] = 1; });
  return weights;
}

function getReimbursementRecipientId(transaction: SummaryTransaction, memberSet: Set<string>): string | null {
  if (transaction.amount >= 0) return null;
  const included = transaction.splitData.includedMemberIds.filter((id) => memberSet.has(id));
  if (included.length !== 2 || !included.includes(transaction.paidById)) return null;
  const recipientId = included.find((id) => id !== transaction.paidById) ?? null;
  if (!recipientId) return null;
  const payerWeight = transaction.splitData.values[transaction.paidById] ?? 0;
  const recipientWeight = transaction.splitData.values[recipientId] ?? 0;
  return payerWeight > 0 && recipientWeight <= 0 ? recipientId : null;
}

export function buildGroupExpenseSummary<T extends SummaryTransaction>(
  members: { id: string }[],
  transactions: T[],
  toDisplayAmount: (transaction: T) => number,
) {
  const memberIds = members.map((member) => member.id);
  const memberSet = new Set(memberIds);
  const balances = new Map<string, MemberBalance>(
    memberIds.map((id) => [id, { memberId: id, paid: 0, owed: 0, net: 0 }]),
  );
  let totalExpenses = 0;
  transactions.forEach((transaction) => {
    const amount = Number(toDisplayAmount(transaction) || 0);
    if (amount === 0) return;
    const recipient = getReimbursementRecipientId(transaction, memberSet);
    if (recipient) {
      const transfer = Math.abs(amount);
      const payer = balances.get(transaction.paidById);
      if (payer) payer.paid += transfer;
      const receiver = balances.get(recipient);
      if (receiver) receiver.owed += transfer;
      return;
    }
    if (amount < 0) return;
    totalExpenses += amount;
    const payer = balances.get(transaction.paidById);
    if (payer) payer.paid += amount;
    const included = transaction.splitData.includedMemberIds.filter((id) => memberSet.has(id));
    const split = included.length > 0 ? included : memberIds;
    if (split.length === 0) return;
    const weights = splitWeights(transaction, split);
    const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0);
    const safeWeight = totalWeight > 0 ? totalWeight : split.length;
    split.forEach((id) => {
      const share = amount * ((weights[id] ?? 1) / safeWeight);
      const balance = balances.get(id);
      if (balance) balance.owed += share;
    });
  });

  const normalizedBalances = [...balances.values()].map((balance) => ({
    ...balance, paid: roundCurrency(balance.paid), owed: roundCurrency(balance.owed),
    net: roundCurrency(balance.paid - balance.owed),
  }));
  const creditors = normalizedBalances.filter((balance) => balance.net > 0.01)
    .map((balance) => ({ ...balance })).sort((a, b) => b.net - a.net);
  const debtors = normalizedBalances.filter((balance) => balance.net < -0.01)
    .map((balance) => ({ ...balance, net: Math.abs(balance.net) })).sort((a, b) => b.net - a.net);
  const settlements: { fromMemberId: string; toMemberId: string; amount: number }[] = [];
  let creditorIndex = 0;
  let debtorIndex = 0;
  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex];
    const debtor = debtors[debtorIndex];
    const amount = roundCurrency(Math.min(creditor.net, debtor.net));
    if (amount > 0.01) settlements.push({ fromMemberId: debtor.memberId, toMemberId: creditor.memberId, amount });
    creditor.net = roundCurrency(creditor.net - amount);
    debtor.net = roundCurrency(debtor.net - amount);
    if (creditor.net <= 0.01) creditorIndex++;
    if (debtor.net <= 0.01) debtorIndex++;
  }
  return { totalExpenses: roundCurrency(totalExpenses), balances: normalizedBalances, settlements };
}
