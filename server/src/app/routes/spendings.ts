import { Hono } from "hono";
import type { HonoCtx, RouteDeps, CsvMapping, CsvImportRow } from "../types";
import {
  requireAuth,
  isUnauthorizedError,
  getUserIdFromSub,
} from "../utils/auth";
import { normalizeCurrency } from "../utils/currency";
import { parseTags } from "../utils/tags";
import { serializeSplitData } from "../utils/splitData";
import { sanitizeImportRow, parseSplitFromCsv } from "../utils/csvSanitize";
import { createId } from "../utils/id";
import { canAccessBatch } from "../db/batches";
import { getBatchMembers, getBatchMemberIds } from "../db/members";
import { getSpendingsForBatch, getSpending } from "../db/spendings";
import type { D1PreparedStatement } from "../../platform/sql-adapter";
import { delegatedExpenseError } from "../utils/expenseInput";
import { splitValidationError } from "../utils/splitValidation";
import { localCalendarDate, type CsvDateOptions } from "../utils/csvDates";

export function createSpendingsRouter({ db }: RouteDeps) {
  const router = new Hono<HonoCtx>();

  router.get("/api/spendings", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const batchId = c.req.query("batchId");
      if (!batchId) return c.json({ error: "batchId is required" }, 400);
      if (!(await canAccessBatch(db, userId, batchId)))
        return c.json({ error: "Forbidden" }, 403);

      const limit = Number(c.req.query("limit") || 200);
      const offset = Number(c.req.query("offset") || 0);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 || !Number.isSafeInteger(offset) || offset < 0) {
        return c.json({ error: "limit must be 1-200 and offset must be a nonnegative integer" }, 400);
      }
      const page = await getSpendingsForBatch(db, batchId, { limit: limit + 1, offset });
      const spendings = page.slice(0, limit);
      const { results: categoryResults } = await db
        .prepare(
          `SELECT DISTINCT category FROM spendings
       WHERE batch_id = ? AND category IS NOT NULL AND TRIM(category) != ''
       ORDER BY category ASC`,
        )
        .bind(batchId)
        .all<{ category: string }>();

      const { results: tagResults } = await db
        .prepare(
          `SELECT DISTINCT tags FROM spendings
              WHERE batch_id = ? AND tags IS NOT NULL AND TRIM(tags) != ''`,
        )
        .bind(batchId)
        .all<{ tags: string }>();

      // Parse tags from comma-separated strings and deduplicate
      const tagSet = new Set<string>();
      tagResults.forEach((row) => {
        if (row.tags) {
          parseTags(row.tags).forEach((tag) => tagSet.add(tag));
        }
      });
      const tags = Array.from(tagSet).sort();

      return c.json({
        spendings,
        categories: categoryResults.map((r) => r.category),
        tags,
        total: spendings.length,
        nextOffset: page.length > limit ? offset + limit : null,
      });
    } catch (err) {
      console.error("[GET /api/spendings] Error:", {
        batchId: c.req.query("batchId"),
        error: err,
      });
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.get("/api/spendings/import-mapping", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const row = await db
        .prepare(
          "SELECT mapping_json FROM user_csv_mappings WHERE user_id = ? LIMIT 1",
        )
        .bind(userId)
        .first<{ mapping_json: string }>();
      let mapping: CsvMapping = {};
      if (row?.mapping_json) {
        try {
          const p = JSON.parse(row.mapping_json);
          if (p && typeof p === "object") mapping = p;
        } catch {
          /* ignore parse errors */
        }
      }
      return c.json({ mapping });
    } catch (err) {
      console.error("[GET /api/spendings/import-mapping] Error:", err);
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.put("/api/spendings/import-mapping", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const body = await c.req.json<{ mapping?: unknown }>();
      const mapping =
        body.mapping && typeof body.mapping === "object"
          ? (body.mapping as CsvMapping)
          : {};
      await db
        .prepare(
          `INSERT INTO user_csv_mappings (id, user_id, mapping_json)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id)
       DO UPDATE SET mapping_json = excluded.mapping_json, updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(`csv_map_${createId()}`, userId, JSON.stringify(mapping))
        .run();
      return c.json({ mapping });
    } catch (err) {
      console.error("[PUT /api/spendings/import-mapping] Error:", err);
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.post("/api/spendings/import", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const body = await c.req.json<{
        batchId?: string;
        rows?: CsvImportRow[];
        currency?: string;
        paidByIdMapping?: Record<string, string>;
        defaultMemberIds?: string[];
        dateOptions?: CsvDateOptions;
      }>();
      if (!body.batchId) return c.json({ error: "batchId is required" }, 400);
      if (!(await canAccessBatch(db, userId, body.batchId)))
        return c.json({ error: "Forbidden" }, 403);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0) return c.json({ error: "rows are required" }, 400);

      const importCurrency = normalizeCurrency(body.currency);
      const members = await getBatchMembers(db, body.batchId);
      const defaultMemberIds = body.defaultMemberIds ?? members.map((member) => member.id);
      if (!Array.isArray(defaultMemberIds) || new Set(defaultMemberIds).size !== defaultMemberIds.length ||
          defaultMemberIds.some((id) => !members.some((member) => member.id === id))) {
        return c.json({ error: "Default participants must be unique members of this group." }, 400);
      }
      const dateOptions = body.dateOptions ?? { referenceDate: localCalendarDate(), dateFormat: "day-first" };
      const paidByIdMapping = body.paidByIdMapping || {};
      const insertedIds: string[] = [];
      let skipped = 0;
      const stmts: D1PreparedStatement[] = [];

      for (const row of rows) {
        let sanitized: ReturnType<typeof sanitizeImportRow>;
        let split: ReturnType<typeof parseSplitFromCsv>;
        try {
          sanitized = sanitizeImportRow(row, members, userId, dateOptions);
          if (sanitized) split = parseSplitFromCsv(sanitized.splitValues, sanitized.splitPeople,
            members, paidByIdMapping, defaultMemberIds, sanitized.amount);
        } catch (error) {
          console.error("[POST /api/spendings/import] Invalid row:", error);
          return c.json({ error: `Row ${insertedIds.length + skipped + 1}: ${error instanceof Error ? error.message : "Invalid import data"}` }, 400);
        }
        if (!sanitized) {
          skipped++;
          continue;
        }
        const id = `spending_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        insertedIds.push(id);
        const rowCurrency = sanitized.currency
          ? normalizeCurrency(sanitized.currency)
          : importCurrency;
        stmts.push(
          db
            .prepare(
              `INSERT INTO spendings
            (id, user_id, batch_id, name, details, description, amount,
             category, tags, currency, date, paid_by_id, split_type, split_data)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              id,
              userId,
              body.batchId,
              sanitized.name,
              sanitized.details || null,
              sanitized.name,
              sanitized.amount,
              sanitized.category,
              sanitized.tags,
              rowCurrency,
              sanitized.transactionDate,
              sanitized.paidById,
              split.type,
              serializeSplitData(split.data),
            ),
        );
      }
      if (stmts.length > 0) await db.batch(stmts);

      const allSpendings = await getSpendingsForBatch(db, body.batchId);
      const imported = allSpendings.filter((s) => insertedIds.includes(s.id));
      return c.json({
        imported,
        importedCount: imported.length,
        skippedCount: skipped,
      });
    } catch (err) {
      console.error("[POST /api/spendings/import] Error:", err);
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.post("/api/spendings", async (c) => {
    try {
      const auth = requireAuth(c);
      const body = await c.req.json<{
        batchId?: string;
        amount?: number;
        name?: string;
        description?: string;
        transactionDate?: string;
        category?: string;
        tags?: string;
        currency?: string;
        paidById?: string;
        splitType?: string;
        splitData?: unknown;
      }>();
      const userId = getUserIdFromSub(auth.sub);
      if (!body.batchId) return c.json({ error: "batchId is required" }, 400);
      if (!(await canAccessBatch(db, userId, body.batchId)))
        return c.json({ error: "Forbidden" }, 403);

      const batchMemberIds = await getBatchMemberIds(db, body.batchId);
      const splitError = splitValidationError(body.amount ?? 0, body.splitType || "equal", body.splitData, batchMemberIds);
      if (splitError) {
        console.warn("[POST /api/spendings] Invalid split:", splitError);
        return c.json({ error: splitError }, 400);
      }
      if (auth.apiScopes !== undefined) {
        const error = delegatedExpenseError(body, batchMemberIds);
        if (error) return c.json({ error }, 400);
      }
      const paidById =
        body.paidById && batchMemberIds.includes(body.paidById)
          ? body.paidById
          : batchMemberIds[0] || userId;
      const transactionName = (body.name || "").trim() || "New transaction";
      const details = (body.description || "").trim();
      const transactionDate = body.transactionDate || new Date().toISOString();
      const currency = normalizeCurrency(body.currency);
      const id = `spending_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      await db
        .prepare(
          `INSERT INTO spendings
        (id, user_id, batch_id, name, details, description, amount,
         category, tags, currency, date, paid_by_id, split_type, split_data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          userId,
          body.batchId,
          transactionName,
          details || null,
          transactionName,
          body.amount ?? 0,
          body.category?.trim() || null,
          body.tags?.trim() || null,
          currency,
          transactionDate,
          paidById,
          body.splitType || "equal",
          serializeSplitData(body.splitData),
        )
        .run();

      const created = await getSpending(db, id);
      return c.json(
        { id, message: "Spending recorded", spending: created },
        201,
      );
    } catch (err) {
      console.error("[POST /api/spendings] Error:", err);
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.patch("/api/spendings/:id", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const spendingId = c.req.param("id");
      let body = await c.req.json<{
        batchId?: string;
        amount?: number;
        name?: string;
        description?: string;
        transactionDate?: string;
        category?: string;
        tags?: string;
        currency?: string;
        paidById?: string;
        splitType?: string;
        splitData?: unknown;
      }>();
      const changedFields = Object.keys(body);

      const existing = await getSpending(db, spendingId);
      if (!existing) return c.json({ error: "Transaction not found" }, 404);
      if (!existing.batch_id || !(await canAccessBatch(db, userId, existing.batch_id))) {
        return c.json({ error: "Forbidden" }, 403);
      }
      if (auth.apiScopes !== undefined) {
        if (body.batchId !== undefined && body.batchId !== existing.batch_id) {
          return c.json({ error: "Delegated updates cannot move expenses between groups" }, 400);
        }
      }
      body = {
        batchId: existing.batch_id, amount: existing.amount, name: existing.name,
        description: existing.details || "", currency: existing.currency,
        transactionDate: existing.transaction_date, category: existing.category || "",
        tags: existing.tags || "", paidById: existing.paid_by_id,
        splitType: existing.split_type, splitData: existing.split_data,
        ...body,
      };

      const batchId = body.batchId || existing.batch_id;
      if (!batchId) return c.json({ error: "batchId is required" }, 400);
      if (!(await canAccessBatch(db, userId, batchId)))
        return c.json({ error: "Forbidden" }, 403);

      const batchMemberIds = await getBatchMemberIds(db, batchId);
      const splitError = splitValidationError(body.amount ?? 0, body.splitType || "equal", body.splitData, batchMemberIds);
      if (splitError) {
        console.warn("[PATCH /api/spendings/:id] Invalid split:", splitError);
        return c.json({ error: splitError }, 400);
      }
      if (auth.apiScopes !== undefined) {
        const error = delegatedExpenseError(body, batchMemberIds);
        if (error) return c.json({ error }, 400);
      }
      const paidById =
        body.paidById && batchMemberIds.includes(body.paidById)
          ? body.paidById
          : batchMemberIds[0] || userId;
      const transactionName = (body.name || "").trim() || "New transaction";
      const details = (body.description || "").trim();
      const currency = normalizeCurrency(body.currency);

      if (auth.apiScopes !== undefined) {
        const updates: Record<string, { column: string; value: unknown }> = {
          name: { column: "name", value: transactionName },
          description: { column: "details", value: details || null },
          amount: { column: "amount", value: body.amount },
          currency: { column: "currency", value: currency },
          transactionDate: { column: "date", value: body.transactionDate },
          category: { column: "category", value: body.category?.trim() || null },
          tags: { column: "tags", value: body.tags?.trim() || null },
          paidById: { column: "paid_by_id", value: paidById },
          splitType: { column: "split_type", value: body.splitType || "equal" },
          splitData: { column: "split_data", value: serializeSplitData(body.splitData) },
        };
        if (!changedFields.length || changedFields.some((key) => !updates[key])) {
          return c.json({ error: "Provide supported expense fields to update; group changes are not supported" }, 400);
        }
        const changes = changedFields.map((key) => updates[key]);
        if (changedFields.includes("name")) changes.push({ column: "description", value: transactionName });
        await db.prepare(`UPDATE spendings SET ${changes.map((change) => `${change.column} = ?`).join(", ")} WHERE id = ?`)
          .bind(...changes.map((change) => change.value), spendingId).run();
        return c.json(await getSpending(db, spendingId));
      }

      await db
        .prepare(
          `UPDATE spendings
       SET batch_id = ?, name = ?, details = ?, description = ?, amount = ?,
           category = ?, tags = ?, currency = ?, date = ?, paid_by_id = ?,
           split_type = ?, split_data = ?
       WHERE id = ?`,
        )
        .bind(
          batchId,
          transactionName,
          details || null,
          transactionName,
          body.amount ?? 0,
          body.category?.trim() || null,
          body.tags?.trim() || null,
          currency,
          body.transactionDate || new Date().toISOString(),
          paidById,
          body.splitType || "equal",
          serializeSplitData(body.splitData),
          spendingId,
        )
        .run();

      return c.json(await getSpending(db, spendingId));
    } catch (err) {
      console.error("[PATCH /api/spendings/:id] Error:", {
        transactionId: c.req.param("id"),
        error: err,
      });
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  router.delete("/api/spendings/:id", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const spendingId = c.req.param("id");

      const existing = await db
        .prepare("SELECT id, batch_id FROM spendings WHERE id = ?")
        .bind(spendingId)
        .first<{ id: string; batch_id: string | null }>();
      if (!existing) return c.json({ error: "Transaction not found" }, 404);

      const batchId = existing.batch_id;
      if (!batchId) return c.json({ error: "batchId is required" }, 400);
      if (!(await canAccessBatch(db, userId, batchId)))
        return c.json({ error: "Forbidden" }, 403);

      await db
        .prepare("DELETE FROM spendings WHERE id = ?")
        .bind(spendingId)
        .run();
      return c.json({ id: spendingId, message: "Transaction deleted" });
    } catch (err) {
      console.error("[DELETE /api/spendings/:id] Error:", {
        transactionId: c.req.param("id"),
        error: err,
      });
      return c.json(
        {
          error: isUnauthorizedError(err)
            ? "Unauthorized"
            : "Internal Server Error",
        },
        isUnauthorizedError(err) ? 401 : 500,
      );
    }
  });

  return router;
}
