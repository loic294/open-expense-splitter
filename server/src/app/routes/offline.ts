import { Hono } from "hono";
import type { HonoCtx, RouteDeps } from "../types";
import { requireAuth, getUserIdFromSub } from "../utils/auth";
import { getBatchMembers, getBatchMemberIds } from "../db/members";
import { canAccessBatch } from "../db/batches";
import { normalizeCurrency, SUPPORTED_CURRENCIES } from "../utils/currency";
import { parseSplitData, serializeSplitData } from "../utils/splitData";
import { validateThemePreferences, isThemeName } from "../utils/themes";
import { splitValidationError } from "../utils/splitValidation";

type Row = Record<string, string | number | null>;
type Resource = {
  table: string;
  keys: Row;
  columns: string[];
  groupId?: string;
  ownerOnly?: boolean;
};

function resourceFor(key: string, userId: string): Resource | null {
  const [kind, id, type, name] = key.split(":");
  if (!["profile", "mapping"].includes(kind) && (!id || !/^[a-zA-Z0-9_-]+$/.test(id))) return null;
  switch (kind) {
    case "profile":
      return { table: "users", keys: { id: userId }, columns: ["name", "email", "picture", "theme", "custom_theme", "override_group_theme", "onboarding_completed"] };
    case "spending":
      return { table: "spendings", keys: { id }, columns: ["batch_id", "name", "description", "details", "amount", "category", "tags", "currency", "date", "paid_by_id", "split_type", "split_data"] };
    case "group":
      return { table: "batches", keys: { id }, columns: ["name", "emoji", "description", "theme"], groupId: id, ownerOnly: true };
    case "currency":
      return { table: "batch_user_currency_preferences", keys: { batch_id: id, user_id: userId }, columns: ["currency"], groupId: id };
    case "columns":
      return { table: "group_column_visibility", keys: { group_id: id, user_id: userId }, columns: ["visible_columns"], groupId: id };
    case "mapping":
      return { table: "user_csv_mappings", keys: { user_id: userId }, columns: ["mapping_json"] };
    case "emoji":
      if (!["category", "tag"].includes(type) || !name) return null;
      return { table: "category_tag_emojis", keys: { batch_id: id, type, name: decodeURIComponent(name) }, columns: ["emoji"], groupId: id };
    default:
      return null;
  }
}

function condition(row: Row) {
  const fields = Object.keys(row);
  return { sql: fields.map((field) => `${field} IS ?`).join(" AND "), values: fields.map((field) => row[field]) };
}

export function createOfflineRouter({ db }: RouteDeps) {
  const router = new Hono<HonoCtx>();
  router.use("/api/offline/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (!c.get("auth")) return c.json({ error: "Unauthorized" }, 401);
    return next();
  });

  router.get("/api/offline/snapshot", async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const resources: Record<string, Row | null> = {};
    const cache: Record<string, unknown> = {};
    const profile = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<Row>();
    if (!profile) return c.json({ error: "User not found" }, 404);
    resources.profile = profile;
    cache["/api/me"] = profile;
    const mapping = await db.prepare("SELECT * FROM user_csv_mappings WHERE user_id = ?").bind(userId).first<Row>();
    resources.mapping = mapping;
    cache["/api/spendings/import-mapping"] = { mapping: mapping ? JSON.parse(String(mapping.mapping_json)) : {} };
    const { results: groups } = await db.prepare(
      `SELECT * FROM batches WHERE owner_id = ? OR id IN (SELECT batch_id FROM batch_members WHERE user_id = ?) ORDER BY created_at DESC`,
    ).bind(userId, userId).all<Row>();
    const hydrated = [];
    for (const group of groups) {
      const id = String(group.id);
      resources[`group:${id}`] = group;
      const { results: rows } = await db.prepare("SELECT * FROM spendings WHERE batch_id = ? ORDER BY date DESC, created_at DESC").bind(id).all<Row>();
      rows.forEach((row) => { resources[`spending:${row.id}`] = row; });
      cache[`/api/spendings?batchId=${encodeURIComponent(id)}`] = {
        spendings: rows.map((row) => ({ ...row, transaction_date: row.date, split_data: parseSplitData(String(row.split_data || "")) })),
      };
      const currency = await db.prepare("SELECT * FROM batch_user_currency_preferences WHERE batch_id = ? AND user_id = ?").bind(id, userId).first<Row>();
      resources[`currency:${id}`] = currency;
      cache[`/api/groups/${id}/currency-preference`] = { batchId: id, currency: normalizeCurrency(currency?.currency), supportedCurrencies: SUPPORTED_CURRENCIES };
      const columns = await db.prepare("SELECT * FROM group_column_visibility WHERE group_id = ? AND user_id = ?").bind(id, userId).first<Row>();
      resources[`columns:${id}`] = columns;
      cache[`/api/groups/${id}/column-visibility`] = { visibleColumns: columns ? String(columns.visible_columns).split(",").filter(Boolean) : "name,amount,currency,paid_by,date,category,tags,split,description".split(",") };
      hydrated.push({
        ...group, members: await getBatchMembers(db, id), canEdit: group.owner_id === userId,
        ...(columns ? { visibleColumns: String(columns.visible_columns).split(",").filter(Boolean) } : {}),
      });
      const { results: emojis } = await db.prepare("SELECT * FROM category_tag_emojis WHERE batch_id = ?").bind(id).all<Row>();
      const emojiMap: Record<string, Record<string, string>> = { category: {}, tag: {} };
      emojis.forEach((row) => {
        resources[`emoji:${id}:${row.type}:${encodeURIComponent(String(row.name))}`] = row;
        emojiMap[String(row.type)][String(row.name)] = String(row.emoji);
      });
      cache[`/api/batches/${id}/emojis`] = emojiMap;
    }
    cache["/api/groups"] = { batches: hydrated, total: hydrated.length };
    c.header("Cache-Control", "no-store");
    return c.json({ resources, cache });
  });

  router.post("/api/offline/sync", async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const body = await c.req.json<{ id: string; resource: string; base: Row | null; value: Row | null }>();
    if (!body.id || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.id) || typeof body.resource !== "string") {
      return c.json({ error: "Invalid offline operation" }, 400);
    }
    const resource = resourceFor(body.resource, userId);
    if (!resource) return c.json({ error: "Unsupported offline resource" }, 400);
    const { table, keys, columns } = resource;
    const keyCondition = condition(keys);
    const current = await db.prepare(`SELECT * FROM ${table} WHERE ${keyCondition.sql}`).bind(...keyCondition.values).first<Row>();
    const groupId = resource.groupId || (table === "spendings" ? String(current?.batch_id || body.value?.batch_id || body.base?.batch_id || "") : null);
    if (groupId && !(await canAccessBatch(db, userId, groupId))) return c.json({ error: "Group access was removed" }, 403);
    if (resource.ownerOnly && current?.owner_id !== userId) return c.json({ error: "Only the group owner can update it" }, 403);
    const receipt = await db.prepare("SELECT resource FROM offline_operations WHERE user_id = ? AND id = ?").bind(userId, body.id).first<{ resource: string }>();
    if (receipt) {
      if (receipt.resource !== body.resource) return c.json({ error: "Operation ID already used" }, 400);
      return c.json({ applied: true, current });
    }
    if (!body.value && !["spendings", "category_tag_emojis"].includes(table)) return c.json({ error: "Deletion is not supported" }, 400);
    if (!current && !["spendings", "category_tag_emojis", "group_column_visibility", "batch_user_currency_preferences", "user_csv_mappings"].includes(table)) {
      return c.json({ error: "Resource no longer exists", current: null }, 409);
    }
    const value: Row = {};
    if (body.value) {
      for (const column of columns) {
        const item = column in body.value ? body.value[column]
          : column === "theme" ? current?.theme ?? "system"
          : column === "custom_theme" ? current?.custom_theme ?? ""
          : column === "override_group_theme" ? current?.override_group_theme ?? 0
          : column === "onboarding_completed" ? current?.onboarding_completed ?? 1
          : undefined;
        if (item !== null && typeof item !== "string" && typeof item !== "number") return c.json({ error: `Invalid ${column}` }, 400);
        value[column] = item;
      }
      try {
        if (table === "users") validateThemePreferences(value);
        if (table === "batches" && !isThemeName(value.theme, false)) throw new Error("Invalid group theme");
      } catch (error) {
        console.error("[POST /api/offline/sync] Invalid theme:", error);
        return c.json({ error: error instanceof Error ? error.message : "Invalid theme" }, 400);
      }
      if (table === "users" && !/^\S+@\S+\.\S+$/.test(String(value.email))) return c.json({ error: "Invalid email address" }, 400);
      if (table === "users" && ![0, 1].includes(Number(value.onboarding_completed))) return c.json({ error: "Invalid guide completion" }, 400);
      if (table === "batches" && !String(value.name || "").trim()) return c.json({ error: "Group name is required" }, 400);
      if (table === "spendings") {
        if (String(value.batch_id) !== groupId) return c.json({ error: "Moving expenses between groups requires internet" }, 400);
        const members = await getBatchMemberIds(db, groupId);
        if (!members.includes(String(value.paid_by_id))) return c.json({ error: "Payer is no longer a group member" }, 400);
        if (typeof value.amount !== "number" || !Number.isFinite(value.amount)) return c.json({ error: "Invalid amount" }, 400);
        value.currency = normalizeCurrency(value.currency);
        let splitData: unknown;
        try {
          splitData = JSON.parse(String(value.split_data));
        } catch (error) {
          console.error("[POST /api/offline/sync] Invalid split JSON:", error);
          return c.json({ error: "Invalid split data" }, 400);
        }
        const splitError = splitValidationError(value.amount, value.split_type, splitData, members);
        if (splitError) {
          console.warn("[POST /api/offline/sync] Invalid split:", splitError);
          return c.json({ error: splitError }, 400);
        }
        value.split_data = serializeSplitData(splitData);
        value.name = String(value.name || "").trim() || "New transaction";
        value.description = value.name;
      }
    }
    const comparable = (row: Row) => Object.fromEntries(Object.entries(row).filter(([field]) => !["created_at", "updated_at"].includes(field)));
    const currentFields = current && comparable(current);
    const baseFields = body.base && comparable(body.base);
    if (table === "users" && baseFields && !("onboarding_completed" in baseFields)) {
      baseFields.onboarding_completed = 1;
    }
    const baseMatches = currentFields === null
      ? body.base === null
      : baseFields && Object.keys(currentFields).length === Object.keys(baseFields).length &&
        Object.entries(currentFields).every(([field, value]) => baseFields[field] === value);
    // Login touches timestamps without changing content; compare all other fields.
    if (!baseMatches) return c.json({ error: "This item changed on another device", current }, 409);
    const baseCondition = currentFields ? condition(currentFields) : keyCondition;
    const receiptGuard = "NOT EXISTS (SELECT 1 FROM offline_operations WHERE user_id = ? AND id = ?)";
    const accessGuard = groupId
      ? "EXISTS (SELECT 1 FROM batches WHERE id = ? AND (owner_id = ? OR id IN (SELECT batch_id FROM batch_members WHERE user_id = ?)))"
      : "1 = 1";
    const accessValues = groupId ? [groupId, userId, userId] : [];
    let sql: string;
    let params: unknown[];
    if (!body.value && !current) {
      sql = `INSERT INTO offline_operations (id, user_id, resource) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE ${keyCondition.sql}) AND ${receiptGuard} AND ${accessGuard}`;
      params = [body.id, userId, body.resource, ...keyCondition.values, userId, body.id, ...accessValues];
    } else if (!body.value) {
      sql = `DELETE FROM ${table} WHERE ${baseCondition.sql} AND ${receiptGuard} AND ${accessGuard}`;
      params = [...baseCondition.values, userId, body.id, ...accessValues];
    } else if (current) {
      const timestamp = "updated_at" in current ? ", updated_at = CURRENT_TIMESTAMP" : "";
      sql = `UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(", ")}${timestamp} WHERE ${baseCondition.sql} AND ${receiptGuard} AND ${accessGuard}`;
      params = [...columns.map((column) => value[column]), ...baseCondition.values, userId, body.id, ...accessValues];
    } else {
      const insert = { id: body.id, ...keys, ...value, ...(table === "spendings" ? { user_id: userId } : {}) };
      sql = `INSERT INTO ${table} (${Object.keys(insert).join(", ")}) SELECT ${Object.keys(insert).map(() => "?").join(", ")} WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE ${keyCondition.sql}) AND ${receiptGuard} AND ${accessGuard}`;
      params = [...Object.values(insert), ...keyCondition.values, userId, body.id, ...accessValues];
    }
    await db.batch([
      db.prepare(sql).bind(...params),
      db.prepare("INSERT INTO offline_operations (id, user_id, resource) SELECT ?, ?, ? WHERE changes() > 0 ON CONFLICT(user_id, id) DO NOTHING").bind(body.id, userId, body.resource),
    ]);
    const applied = await db.prepare("SELECT id FROM offline_operations WHERE user_id = ? AND id = ?").bind(userId, body.id).first();
    const updated = await db.prepare(`SELECT * FROM ${table} WHERE ${keyCondition.sql}`).bind(...keyCondition.values).first<Row>();
    if (!applied) return c.json({ error: "This item changed while syncing", current: updated }, 409);
    return c.json({ applied: true, current: updated });
  });
  return router;
}
