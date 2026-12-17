export type CsvDateFormat = "day-first" | "month-first";
export type CsvDateOptions = { referenceDate: string; dateFormat: CsvDateFormat };

export function localCalendarDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function calendarDate(year: number, month: number, day: number): string {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error("Invalid calendar date.");
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeCsvDate(value: unknown, options: CsvDateOptions): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.referenceDate) ||
      !["day-first", "month-first"].includes(options.dateFormat)) throw new Error("Invalid CSV date settings.");
  const [year, month, day] = options.referenceDate.split("-").map(Number);
  calendarDate(year, month, day);
  const raw = value == null ? "" : String(value).trim();
  if (!raw) return options.referenceDate;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/);
  if (iso) return calendarDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = raw.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
  if (numeric) {
    const first = Number(numeric[1]), second = Number(numeric[2]);
    return calendarDate(numeric[3] ? Number(numeric[3]) : year,
      options.dateFormat === "month-first" ? first : second,
      options.dateFormat === "month-first" ? second : first);
  }
  throw new Error(`Unsupported date "${raw}". Use YYYY-MM-DD or the selected numeric date format.`);
}
