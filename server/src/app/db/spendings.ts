import type { D1Database } from "../../platform/sql-adapter";
import { parseSplitData } from "../utils/splitData";

export type Spending = {
  id: string;
  batch_id: string;
  name: string;
  details: string | null;
  amount: number;
  currency: string;
  transaction_date: string;
  category: string | null;
  tags: string | null;
  paid_by_id: string;
  split_type: string;
  split_data: { includedMemberIds?: string[]; values?: Record<string, number> } | null;
};

export async function getSpending(db: D1Database, id: string): Promise<Spending | null> {
  const row = await db.prepare(
    `SELECT *, COALESCE(name, description) AS name, date AS transaction_date FROM spendings WHERE id = ?`,
  ).bind(id).first<Omit<Spending, "split_data"> & { split_data: string | null }>();
  return row ? { ...row, split_data: parseSplitData(row.split_data) as Spending["split_data"] } : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getSpendingsForBatch(
  db: D1Database,
  batchId: string,
  pagination = { limit: 200, offset: 0 },
): Promise<any[]> {
  const { results } = await db
    .prepare(
      `SELECT id, user_id, batch_id,
              COALESCE(name, description) AS name,
              details, description, amount, category, tags, currency,
              date AS transaction_date, paid_by_id, split_type, split_data, created_at
       FROM spendings
       WHERE batch_id = ?
       ORDER BY date DESC, created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(batchId, pagination.limit, pagination.offset)
    .all();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return results.map((s: any) => ({
    ...s,
    split_data: parseSplitData(s.split_data as string | null),
  }));
}
