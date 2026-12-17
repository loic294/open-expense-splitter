export type ExpenseSplitType = "equal" | "amount" | "percent";
export type ExpenseSplitData = { includedMemberIds: string[]; values: Record<string, number> };

export function allocateSplitValues(memberIds: string[], total: number, weights?: Record<string, number>): Record<string, number> {
  if (!memberIds.length) return {};
  const units = Math.round(Math.abs(total) * 100);
  const weightTotal = memberIds.reduce((sum, id) => sum + (weights?.[id] || 0), 0);
  const shares = memberIds.map((id, index) => {
    const raw = units * (weightTotal > 0 ? (weights?.[id] || 0) / weightTotal : 1 / memberIds.length);
    return { id, index, units: Math.floor(raw), fraction: raw - Math.floor(raw) };
  });
  const remainder = units - shares.reduce((sum, share) => sum + share.units, 0);
  [...shares].sort((a, b) => b.fraction - a.fraction || a.index - b.index)
    .slice(0, remainder).forEach((share) => { share.units++; });
  return Object.fromEntries(shares.map((share) => [share.id, share.units / 100]));
}

export function splitValidationError(
  amount: number, splitType: unknown, splitData: unknown, memberIds: string[],
): string | undefined {
  if (!Number.isFinite(amount)) return "Enter a finite expense amount.";
  if (!["equal", "amount", "percent"].includes(String(splitType))) return "Choose a valid split mode.";
  if (splitData == null) {
    return splitType === "equal" && memberIds.length > 0 ? undefined : "Select at least one person.";
  }
  if (typeof splitData !== "object" || !("includedMemberIds" in splitData) || !("values" in splitData)) {
    return "Invalid split data.";
  }
  const { includedMemberIds: included, values } = splitData;
  if (!Array.isArray(included) || !included.length) return "Select at least one person.";
  if (new Set(included).size !== included.length ||
      included.some((id) => typeof id !== "string" || !memberIds.includes(id))) {
    return "Split people must be unique members of this group.";
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) return "Invalid split values.";
  if (Object.entries(values).some(([id, value]) => !memberIds.includes(id) ||
      typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
    return "Split values must be finite, non-negative numbers for group members.";
  }
  if (splitType === "equal") return undefined;
  const allocation = values as Record<string, number>;
  const total = included.reduce((sum: number, id: string) => sum + (allocation[id] ?? 0), 0);
  const expected = splitType === "percent" ? 100 : Math.round(Math.abs(amount) * 100) / 100;
  if (Math.abs(total - expected) > 0.000001) {
    return splitType === "percent" ? "Percentages must total 100%." : "Shares must total the expense amount.";
  }
  return undefined;
}
