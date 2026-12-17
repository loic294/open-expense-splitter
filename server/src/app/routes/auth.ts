import { Hono } from "hono";
import type { HonoCtx, RouteDeps } from "../types";
import { validateThemePreferences } from "../utils/themes";
import { authProfilePicture } from "../utils/profilePictures";
import {
  requireAuth,
  isUnauthorizedError,
  getUserIdFromSub,
} from "../utils/auth";

export function createAuthRouter({ db }: RouteDeps) {
  const router = new Hono<HonoCtx>();

  router.get("/api/users", async (c) => {
    try {
      requireAuth(c);
      const { results } = await db
        .prepare(
          "SELECT id, auth0_id, email, name, picture, created_at FROM users ORDER BY COALESCE(name, email) ASC",
        )
        .all();
      return c.json({ users: results, total: results.length });
    } catch (err) {
      console.error("[GET /api/users] Error:", err);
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

  router.get("/api/me", async (c) => {
    try {
      const auth = requireAuth(c);
      const user = await db
        .prepare(
          "SELECT id, auth0_id, email, name, picture, theme, custom_theme, override_group_theme, onboarding_completed, created_at FROM users WHERE auth0_id = ?",
        )
        .bind(auth.sub)
        .first();
      if (!user) return c.json({ error: "User not found" }, 404);
      return c.json(user);
    } catch (err) {
      console.error("[GET /api/me] Error:", err);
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

  router.post("/api/auth/login", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      await db
        .prepare(
          `INSERT INTO users (id, auth0_id, email, name, picture, onboarding_completed)
       VALUES (?, ?, ?, ?, ?, 0)
       ON CONFLICT(auth0_id) DO UPDATE SET
         email = COALESCE(users.email, excluded.email),
         name  = COALESCE(users.name,  excluded.name),
         picture = COALESCE(NULLIF(TRIM(users.picture), ''), excluded.picture),
         updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(userId, auth.sub, auth.email, auth.name || auth.email, authProfilePicture(auth.picture))
        .run();
      return c.json({ message: "User created/updated", userId });
    } catch (err) {
      console.error("[POST /api/auth/login] Error:", err);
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

  router.post("/api/me/onboarding", async (c) => {
    try {
      const userId = getUserIdFromSub(requireAuth(c).sub);
      const result = await db.prepare("UPDATE users SET onboarding_completed = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(userId).run();
      if (!result.meta.changes) return c.json({ error: "User not found" }, 404);
      return c.json(await db.prepare("SELECT id, name, email, picture, theme, custom_theme, override_group_theme, onboarding_completed FROM users WHERE id = ?").bind(userId).first());
    } catch (error) {
      console.error("[POST /api/me/onboarding] Error:", error);
      return c.json({ error: isUnauthorizedError(error) ? "Unauthorized" : "Could not save guide completion" }, isUnauthorizedError(error) ? 401 : 500);
    }
  });

  router.patch("/api/me", async (c) => {
    try {
      const auth = requireAuth(c);
      const body = await c.req.json<{
        name?: string;
        email?: string;
        picture?: string;
        theme?: string;
        custom_theme?: string;
        override_group_theme?: number;
      }>();
      const existing = await db.prepare(
        "SELECT theme, custom_theme, override_group_theme FROM users WHERE auth0_id = ?",
      ).bind(auth.sub).first();
      if (!existing) return c.json({ error: "User not found" }, 404);
      try {
        validateThemePreferences({ ...existing, ...body });
      } catch (error) {
        console.error("[PATCH /api/me] Invalid theme:", error);
        return c.json({ error: error instanceof Error ? error.message : "Invalid theme" }, 400);
      }
      const name = (body.name || "").trim();
      const email = (body.email || "").trim().toLowerCase();
      const picture = (body.picture || "").trim();
      if (!email || !/^\S+@\S+\.\S+$/.test(email))
        return c.json({ error: "Invalid email address" }, 400);

      const result = await db
        .prepare(
          `UPDATE users
       SET name = ?, email = ?, picture = ?,
           theme = COALESCE(?, theme), custom_theme = COALESCE(?, custom_theme),
           override_group_theme = COALESCE(?, override_group_theme), updated_at = CURRENT_TIMESTAMP
       WHERE auth0_id = ?`,
        )
        .bind(name || null, email, picture || null, body.theme ?? null,
          body.custom_theme ?? null, body.override_group_theme ?? null, auth.sub)
        .run();
      if (!result.meta.changes) return c.json({ error: "User not found" }, 404);

      const updated = await db
        .prepare(
          "SELECT id, auth0_id, email, name, picture, theme, custom_theme, override_group_theme, onboarding_completed, created_at, updated_at FROM users WHERE auth0_id = ?",
        )
        .bind(auth.sub)
        .first();
      return c.json(updated);
    } catch (err) {
      console.error("[PATCH /api/me] Error:", err);
      if (
        err instanceof Error &&
        err.message.includes("UNIQUE constraint failed")
      )
        return c.json({ error: "Email already in use" }, 409);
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
