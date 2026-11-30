import { Hono } from "hono";
import type { HonoCtx, RouteDeps } from "../types";
import {
  requireAuth,
  isUnauthorizedError,
  getUserIdFromSub,
} from "../utils/auth";
import {
  normalizeEmail,
  isValidEmail,
  buildInviteUrl,
} from "../utils/normalize";
import { createId } from "../utils/id";
import { getKnownContacts } from "../db/contacts";

export function createContactsRouter({ db, frontendBaseUrl }: RouteDeps) {
  const router = new Hono<HonoCtx>();

  router.get("/api/contacts", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const contacts = await getKnownContacts(db, userId);
      if (auth.apiScopes !== undefined) return c.json({ contacts });
      const { results } = await db
        .prepare(
          `SELECT id, email, token, status, created_at, accepted_at
       FROM platform_invites WHERE inviter_user_id = ? ORDER BY created_at DESC`,
        )
        .bind(userId)
        .all();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sentInvites = results.map((invite: any) => ({
        ...invite,
        invitePath: `/invites/platform/${invite.token}`,
        inviteUrl: buildInviteUrl(
          `/invites/platform/${invite.token}`,
          frontendBaseUrl,
        ),
      }));
      return c.json({ contacts, sentInvites });
    } catch (err) {
      console.error("[GET /api/contacts] Error:", err);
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

  router.post("/api/contacts/invites", async (c) => {
    try {
      const auth = requireAuth(c);
      const userId = getUserIdFromSub(auth.sub);
      const body = await c.req.json<{ email?: string; temporaryMemberId?: string }>();
      if (body.temporaryMemberId !== undefined &&
          (typeof body.temporaryMemberId !== "string" || !body.temporaryMemberId.trim())) {
        return c.json({ error: "Invalid temporary member identifier" }, 400);
      }
      let email = normalizeEmail(body.email);
      if (body.temporaryMemberId) {
        const member = await db.prepare(
          `SELECT tm.email FROM batch_temporary_members tm
           JOIN batches b ON b.id = tm.batch_id
           WHERE tm.id = ? AND b.owner_id = ?`,
        ).bind(body.temporaryMemberId, userId).first<{ email: string | null }>();
        if (!member) {
          return c.json({ error: "Temporary member not found in your groups" }, 404);
        }
        email = normalizeEmail(member.email);
      }
      if (email && !isValidEmail(email))
        return c.json({ error: "Invalid email address" }, 400);
      const token = createId().replace(/-/g, "");
      const inviteId = `platform_invite_${createId()}`;
      await db
        .prepare(
          `INSERT INTO platform_invites (id, inviter_user_id, email, token, status, temporary_member_id)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
        )
        .bind(inviteId, userId, email || null, token, body.temporaryMemberId || null)
        .run();
      return c.json(
        {
          id: inviteId,
          email: email || null,
          token,
          status: "pending",
          invitePath: `/invites/platform/${token}`,
          inviteUrl: buildInviteUrl(
            `/invites/platform/${token}`,
            frontendBaseUrl,
          ),
        },
        201,
      );
    } catch (err) {
      console.error("[POST /api/contacts/invites] Error:", err);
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
