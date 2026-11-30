import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import { z } from "zod";
import type { CsvMapping, HonoCtx, RouteDeps } from "../types";
import { getUserIdFromSub, isUnauthorizedError, requireAuth } from "../utils/auth";
import { createId } from "../utils/id";

const presetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  mapping: z.record(
    z.enum([
      "amount", "name", "description", "transactionDate", "category", "tags",
      "currency", "paidById", "splitValues", "splitPeople",
    ]),
    z.union([z.string(), z.array(z.string())]),
  ),
});

type PresetRow = { id: string; name: string; mapping_json: string };

function toPreset(row: PresetRow) {
  return { id: row.id, name: row.name, mapping: JSON.parse(row.mapping_json) as CsvMapping };
}

export function createCsvMappingPresetsRouter({ db }: RouteDeps) {
  const router = new Hono<HonoCtx>();
  const path = "/api/spendings/import-presets";
  router.use(`${path}*`, async (c, next) => {
    requireAuth(c);
    await next();
  });
  router.onError((error, c) => {
    console.error("[csv mapping presets] Request failed", {
      method: c.req.method, path: c.req.path, requestId: c.get("requestId"), error,
    });
    if (error instanceof HTTPException && error.status === 400) {
      return c.json({ error: error.message }, 400);
    }
    return c.json(
      { error: isUnauthorizedError(error) ? "Unauthorized" : "Internal Server Error" },
      isUnauthorizedError(error) ? 401 : 500,
    );
  });
  const validatePreset = validator("json", (value, c) => {
    const parsed = presetSchema.safeParse(value);
    if (!parsed.success) {
      console.warn("[csv mapping presets] Invalid preset", { requestId: c.get("requestId") });
      return c.json({ error: "A name (1-80 characters) and valid column mapping are required." }, 400);
    }
    return parsed.data;
  });

  router.get(path, async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const { results } = await db.prepare(
      "SELECT id, name, mapping_json FROM user_csv_mapping_presets WHERE user_id = ? ORDER BY name COLLATE NOCASE, id",
    ).bind(userId).all<PresetRow>();
    return c.json({ presets: results.map(toPreset) });
  });

  router.post(path, validatePreset, async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const { name, mapping } = c.req.valid("json");
    const id = `csv_preset_${createId()}`;
    await db.prepare(
      "INSERT INTO user_csv_mapping_presets (id, user_id, name, mapping_json) VALUES (?, ?, ?, ?)",
    ).bind(id, userId, name, JSON.stringify(mapping)).run();
    return c.json({ preset: { id, name, mapping } }, 201);
  });

  router.put(`${path}/:id`, validatePreset, async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const id = c.req.param("id");
    const { name, mapping } = c.req.valid("json");
    const result = await db.prepare(
      "UPDATE user_csv_mapping_presets SET name = ?, mapping_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
    ).bind(name, JSON.stringify(mapping), id, userId).run();
    if (!result.meta.changes) return c.json({ error: "Preset not found" }, 404);
    return c.json({ preset: { id, name, mapping } });
  });

  router.delete(`${path}/:id`, async (c) => {
    const userId = getUserIdFromSub(requireAuth(c).sub);
    const result = await db.prepare(
      "DELETE FROM user_csv_mapping_presets WHERE id = ? AND user_id = ?",
    ).bind(c.req.param("id"), userId).run();
    if (!result.meta.changes) return c.json({ error: "Preset not found" }, 404);
    return c.json({ success: true });
  });
  return router;
}
