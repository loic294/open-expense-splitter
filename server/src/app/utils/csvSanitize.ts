import type { CsvImportRow } from "../types";
import { localCalendarDate, normalizeCsvDate, type CsvDateOptions } from "./csvDates";
import { splitValidationError } from "./splitValidation";

export function sanitizeTextValue(value: unknown, maxLength = 200): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeAmountValue(value: unknown): number | null {
  if (typeof value === "number")
    return Number.isFinite(value)
      ? Math.round(Math.abs(value) * 100) / 100
      : null;
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(/\s+/g, "")
    .replace(/,/g, ".")
    .replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "." || cleaned === "-" || cleaned === "-.")
    return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed)
    ? Math.round(Math.abs(parsed) * 100) / 100
    : null;
}

export function sanitizeDateValue(value: unknown, options: CsvDateOptions = {
  referenceDate: localCalendarDate(), dateFormat: "day-first",
}): string {
  return normalizeCsvDate(value, options);
}

export function resolvePaidById(
  value: unknown,
  members: Array<{ id: string; email: string | null; name: string | null }>,
  fallbackUserId: string,
): string {
  if (typeof value !== "string" || !value.trim())
    return members[0]?.id || fallbackUserId;
  const norm = value.trim().toLowerCase();
  const matched = members.find(
    (m) =>
      m.id.toLowerCase() === norm ||
      m.email?.toLowerCase() === norm ||
      (m.name && m.name.toLowerCase() === norm),
  );
  return matched?.id || members[0]?.id || fallbackUserId;
}

export function sanitizeImportRow(
  row: CsvImportRow,
  members: Array<{ id: string; email: string | null; name: string | null }>,
  fallbackUserId: string,
  dateOptions?: CsvDateOptions,
): {
  amount: number;
  name: string;
  details: string;
  transactionDate: string;
  category: string | null;
  tags: string | null;
  currency: string | null;
  paidById: string;
  splitValues: string | null;
  splitPeople: string | null;
} | null {
  const amount = sanitizeAmountValue(row.amount);
  if (amount === null) return null;
  return {
    amount,
    name: sanitizeTextValue(row.name, 120) || "Imported transaction",
    details: sanitizeTextValue(row.description, 300),
    transactionDate: sanitizeDateValue(row.transactionDate, dateOptions),
    category: sanitizeTextValue(row.category, 80) || null,
    tags: sanitizeTextValue(row.tags, 120) || null,
    currency: sanitizeTextValue(row.currency, 20) || null,
    paidById: resolvePaidById(row.paidById, members, fallbackUserId),
    splitValues: sanitizeTextValue(row.splitValues, 300) || null,
    splitPeople: sanitizeTextValue(row.splitPeople, 300) || null,
  };
}

export function parseSplitFromCsv(
  splitValuesStr: string | null,
  splitPeopleStr: string | null,
  members: Array<{ id: string; email: string | null; name: string | null }>,
  paidByIdMapping: Record<string, string>,
  defaultMemberIds = members.map((member) => member.id),
  amount?: number,
): {
  type: "equal" | "amount" | "percent";
  data: { includedMemberIds: string[]; values: Record<string, number> } | null;
} {
  if (!splitPeopleStr?.trim()) {
    if (splitValuesStr?.trim()) throw new Error("Split values require split people.");
    const data = { includedMemberIds: defaultMemberIds, values: {} };
    const error = splitValidationError(amount ?? 0, "equal", data, members.map((member) => member.id));
    if (error) throw new Error(error);
    return { type: "equal", data };
  }

  const valuesParts = (splitValuesStr || "")
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
  const peopleParts = splitPeopleStr
    .split(";")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  // Lists must have same length
  if (valuesParts.length && valuesParts.length !== peopleParts.length) {
    throw new Error("Split values and people must have the same number of entries.");
  }

  // Parse values as numbers
  const parsedValues: number[] = [];
  for (const val of valuesParts) {
    const num = Number(val.replace(/,/g, ".").replace(/%$/, ""));
    if (!Number.isFinite(num) || num < 0) {
      throw new Error("Invalid split value.");
    }
    parsedValues.push(num);
  }

  // Resolve people to member IDs
  const includedMemberIds: string[] = [];
  const values: Record<string, number> = {};

  for (let i = 0; i < peopleParts.length; i++) {
    const person = peopleParts[i];
    // First try paidByIdMapping, then try direct member lookup
    let memberId: string | undefined = paidByIdMapping[person];
    if (!memberId) {
      const member = members.find(
        (m) =>
          m.id === person ||
          m.email === person ||
          (m.name && m.name.toLowerCase() === person.toLowerCase()),
      );
      memberId = member?.id;
    }
    if (!memberId || !members.some((member) => member.id === memberId)) {
      throw new Error(`Unknown split person "${person}". Map them to a group member.`);
    }
    if (!includedMemberIds.includes(memberId)) {
      includedMemberIds.push(memberId);
    }
    if (valuesParts.length) values[memberId] = (values[memberId] || 0) + parsedValues[i];
  }

  // Determine split type: if any value looks like percent, assume percent; otherwise amount
  const isPercent = valuesParts.some((v) => v.includes("%"));
  if (isPercent && valuesParts.some((value) => !value.endsWith("%"))) throw new Error("Do not mix percentages and amounts.");
  const splitType = !valuesParts.length ? "equal" : isPercent ? "percent" : "amount";
  const data = { includedMemberIds, values };
  const error = splitValidationError(amount ?? (splitType === "amount"
    ? Object.values(values).reduce((sum, value) => sum + value, 0) : 0), splitType, data, members.map((member) => member.id));
  if (error) throw new Error(error);

  return {
    type: splitType,
    data,
  };
}
