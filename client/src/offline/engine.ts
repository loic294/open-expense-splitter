import { parseTags } from "../utils/tags";
import { normalizeCurrency, SUPPORTED_CURRENCIES, splitValidationError } from "../utils/spending";
import { readLocalData, updateLocalData, type LocalData, type Operation, type Row, type Snapshot } from "./store";
import type { callApi } from "../api";
import type { Group, ProfileForm, SplitData, TemporaryMemberInput } from "../types";
import { validateThemePreferences, isThemeName } from "../../../server/src/app/utils/themes";
import { reportError, trackMutation } from "../utils/analytics";

export type Transport = (endpoint: string, options?: RequestInit) => ReturnType<typeof callApi>;
interface MutationBody extends Partial<ProfileForm> {
  batchId?: string;
  amount?: number;
  description?: string;
  transactionDate?: string;
  category?: string;
  tags?: string;
  currency?: string;
  paidById?: string;
  splitType?: string;
  splitData?: SplitData;
  emoji?: string;
  memberIds?: string[];
  inviteEmails?: string[];
  temporaryMembers?: TemporaryMemberInput[];
  visibleColumns?: string[];
  type?: string;
  mapping?: Record<string, string | string[]>;
}
export const OFFLINE_CHANGED = "expense-splitter:offline-changed";
export const OFFLINE_REFRESHED = "expense-splitter:offline-refreshed";

export class SyncError extends Error {
  constructor(message: string, public status: number, public current?: Row | null) {
    super(message);
  }
}

export function canonicalEndpoint(endpoint: string) {
  return endpoint.replace(/^\/api\/batches\/([^/]+)\/(currency-preference|column-visibility)/, "/api/groups/$1/$2");
}

export function applyOperation(snapshot: Snapshot, op: Operation) {
  snapshot.resources[op.resource] = op.value;
  const [kind, id, type, name] = op.resource.split(":");
  if (kind === "profile") snapshot.cache["/api/me"] = op.value;
  if (kind === "mapping") snapshot.cache["/api/spendings/import-mapping"] = { mapping: JSON.parse(String(op.value?.mapping_json || "{}")) };
  if (kind === "group") {
    const groups = snapshot.cache["/api/groups"] as { batches: Row[] };
    groups.batches = op.value
      ? groups.batches.map((group) => group.id === id ? { ...group, ...op.value } : group)
      : groups.batches.filter((group) => group.id !== id);
  }
  if (kind === "currency") snapshot.cache[`/api/groups/${id}/currency-preference`] = { batchId: id, currency: op.value?.currency, supportedCurrencies: SUPPORTED_CURRENCIES };
  if (kind === "columns") {
    const visibleColumns = String(op.value?.visible_columns).split(",").filter(Boolean);
    snapshot.cache[`/api/groups/${id}/column-visibility`] = { visibleColumns };
    const groups = snapshot.cache["/api/groups"] as { batches: Array<{ id: string; visibleColumns?: string[] }> };
    groups.batches = groups.batches.map((group) => group.id === id ? { ...group, visibleColumns } : group);
  }
  if (kind === "emoji") {
    const map = snapshot.cache[`/api/batches/${id}/emojis`] as Record<string, Record<string, string>>;
    if (op.value) map[type][decodeURIComponent(name)] = String(op.value.emoji);
    else delete map[type][decodeURIComponent(name)];
  }
  if (kind === "spending") {
    const batchId = op.value?.batch_id || op.base?.batch_id;
    const endpoint = `/api/spendings?batchId=${encodeURIComponent(String(batchId))}`;
    const data = snapshot.cache[endpoint] as { spendings: Record<string, unknown>[] } | undefined;
    if (!data) return;
    data.spendings = data.spendings.filter((row) => row.id !== id);
    if (op.value) data.spendings.unshift({
      ...op.value, transaction_date: op.value.date,
      split_data: JSON.parse(String(op.value.split_data || "{}")),
    });
    data.spendings.sort((a, b) => String(b.transaction_date).localeCompare(String(a.transaction_date)));
  }
}

export function localView(data: LocalData) {
  const view = structuredClone(data.snapshot);
  data.queue.forEach((op) => applyOperation(view, op));
  for (const [endpoint, value] of Object.entries(view.cache)) {
    if (!endpoint.startsWith("/api/spendings?")) continue;
    const list = value as { spendings: Row[]; categories?: string[]; tags?: string[]; total?: number };
    list.categories = [...new Set(list.spendings.map((row) => String(row.category || "")).filter(Boolean))].sort();
    list.tags = [...new Set(list.spendings.flatMap((row) => parseTags(String(row.tags || ""))))].sort();
    list.total = list.spendings.length;
  }
  return view;
}

function operationFor(endpoint: string, method: string, body: MutationBody, data: LocalData): Operation | null {
  const snapshot = localView(data);
  const id = crypto.randomUUID();
  let resource = "";
  let value: Row | null = null;
  let label = endpoint;
  const expense = endpoint.match(/^\/api\/spendings(?:\/([^/]+))?$/);
  const group = endpoint.match(/^\/api\/groups\/([^/]+)(?:\/(currency-preference|column-visibility|theme))?$/);
  const emoji = endpoint.match(/^\/api\/batches\/([^/]+)\/emojis(?:\/(category|tag)\/(.+))?$/);
  if (expense && (
    (!expense[1] && method === "POST") ||
    (expense[1] && !["import", "import-mapping"].includes(expense[1]) && ["PATCH", "DELETE"].includes(method))
  )) {
    const spendingId = expense[1] || `offline_${id}`;
    resource = `spending:${spendingId}`;
    const existing = snapshot.resources[resource];
    if (method !== "POST" && !existing) throw new Error("This expense is not available offline. Connect and refresh first.");
    const batchId = String(body.batchId || existing?.batch_id || "");
    if (!snapshot.cache[`/api/spendings?batchId=${encodeURIComponent(batchId)}`]) throw new Error("Open this group online before editing it offline.");
    const groups = snapshot.cache["/api/groups"] as { batches: Group[] };
    const memberIds = groups.batches.find((group) => group.id === batchId)?.members.map((member) => member.id) || [];
    const paidById = body.paidById || memberIds[0];
    if (!paidById) throw new Error("A payer is required before saving this expense.");
    label = `${method === "DELETE" ? "Delete" : "Save"} expense: ${body.name || existing?.name || "New transaction"}`;
    if (method !== "DELETE") value = {
      ...existing, id: spendingId, batch_id: batchId,
      name: (body.name || "").trim() || "New transaction",
      description: (body.name || "").trim() || "New transaction", details: body.description?.trim() || null,
      amount: body.amount ?? 0, currency: normalizeCurrency(body.currency),
      date: body.transactionDate || new Date().toISOString(),
      category: body.category?.trim() || null, tags: body.tags?.trim() || null,
      paid_by_id: paidById, split_type: body.splitType || "equal",
      split_data: JSON.stringify(body.splitData || { includedMemberIds: memberIds, values: {} }),
    };
    if (value) {
      const error = splitValidationError(Number(value.amount), value.split_type, JSON.parse(String(value.split_data)), memberIds);
      if (error) {
        console.warn("[offline] Invalid split:", error);
        throw new Error(error);
      }
    }
  } else if (endpoint === "/api/me/onboarding" && method === "POST") {
    resource = "profile";
    if (!snapshot.resources.profile) throw new Error("Connect to load your profile before saving the guide.");
    value = { ...snapshot.resources.profile, onboarding_completed: 1 };
    label = "Complete introductory guide";
  } else if (endpoint === "/api/me" && method === "PATCH") {
    resource = "profile";
    validateThemePreferences({ ...snapshot.resources.profile, ...body });
    value = { ...snapshot.resources.profile, name: String(body.name || "").trim(), email: String(body.email || "").trim().toLowerCase(), picture: String(body.picture || "").trim(),
      theme: body.theme ?? snapshot.resources.profile?.theme ?? "system",
      custom_theme: body.custom_theme ?? snapshot.resources.profile?.custom_theme ?? "",
      override_group_theme: body.override_group_theme ?? snapshot.resources.profile?.override_group_theme ?? 0 };
    label = "Save profile";
  } else if (group && group[2] === "theme" && method === "PUT") {
    resource = `group:${group[1]}`;
    if (!snapshot.resources[resource]) throw new Error("Connect to load this group's settings first.");
    if (!isThemeName(body.theme, false)) throw new Error("Invalid group theme");
    value = { ...snapshot.resources[resource], theme: body.theme };
    label = "Save group theme";
  } else if (group && group[2] && method === "PUT") {
    resource = `${group[2] === "currency-preference" ? "currency" : "columns"}:${group[1]}`;
    value = { ...snapshot.resources[resource], ...(group[2] === "currency-preference" ? { currency: normalizeCurrency(body.currency) } : { visible_columns: (body.visibleColumns || []).join(",") }) };
    label = `Save ${group[2]}`;
  } else if (group && !group[2] && method === "PATCH") {
    resource = `group:${group[1]}`;
    const groups = snapshot.cache["/api/groups"] as { batches: Group[] };
    const existing = groups.batches.find((item) => item.id === group[1]);
    if (!existing) throw new Error("Connect to load this group first.");
    const realIds = existing.members.filter((member) => !member.is_temporary).map((member) => member.id).sort();
    const temp = existing.members.filter((member) => member.is_temporary).map((member) => ({ id: member.id, name: member.name || "", email: member.temporary_email || member.email || "" }));
    if ((body.inviteEmails || []).length || JSON.stringify([...(body.memberIds || realIds)].sort()) !== JSON.stringify(realIds) ||
      JSON.stringify(body.temporaryMembers || temp) !== JSON.stringify(temp)) return null;
    value = { ...snapshot.resources[resource], name: (body.name || "").trim(), emoji: body.emoji || existing.emoji, description: snapshot.resources[resource]?.description ?? null,
      theme: existing.theme ?? "system" };
    label = `Save group: ${body.name}`;
  } else if (emoji && ["POST", "DELETE"].includes(method)) {
    resource = `emoji:${emoji[1]}:${emoji[2] || body.type}:${emoji[3] || encodeURIComponent(body.name || "")}`;
    if (!snapshot.cache[`/api/batches/${emoji[1]}/emojis`]) throw new Error("Connect to load this group's settings first.");
    if (method !== "DELETE") value = { ...snapshot.resources[resource], emoji: body.emoji || "" };
    label = `Save ${emoji[2] || body.type} emoji`;
  } else if (endpoint === "/api/spendings/import-mapping" && method === "PUT") {
    resource = "mapping";
    value = { ...snapshot.resources.mapping, mapping_json: JSON.stringify(body.mapping || {}) };
    label = "Save import mapping";
  } else {
    return null;
  }
  const previous = [...data.queue].reverse().find((op) => op.resource === resource);
  return { id, resource, base: data.snapshot.resources[resource] ?? null, value, label, dependsOn: previous?.id };
}

export class OfflineClient {
  private running?: Promise<void>;
  constructor(
    public account: string,
    private transport: Transport,
    private online = () => navigator.onLine,
    private notify = (event: string) => window.dispatchEvent(new Event(event)),
  ) {}

  async refresh() {
    const snapshot = await this.transport("/api/offline/snapshot") as Snapshot;
    await updateLocalData(this.account, (data) => {
      data.snapshot = snapshot;
      data.updatedAt = Date.now();
      if (!data.queue.length) delete data.syncError;
    });
    this.notify(OFFLINE_REFRESHED);
    this.notify(OFFLINE_CHANGED);
  }

  async request(rawEndpoint: string, options: RequestInit = {}) {
    const endpoint = canonicalEndpoint(rawEndpoint);
    const method = options.method || "GET";
    const body: MutationBody = typeof options.body === "string" ? JSON.parse(options.body) : {};
    const data = await readLocalData(this.account);
    if (method === "GET") {
      const view = localView(data);
      if (endpoint in view.cache) return view.cache[endpoint];
    }
    const readOnly = method === "GET" || endpoint === "/api/exchange-rates/resolve";
    const readKey = `${method}:${endpoint}:${JSON.stringify(body)}`;
    if (readOnly) {
      if (!this.online()) {
        if (readKey in data.reads) return data.reads[readKey];
        throw new Error("This data is not saved on this device. Connect to load it first.");
      }
      try {
        const result = await this.transport(endpoint, options);
        await updateLocalData(this.account, (state) => { state.reads[readKey] = result; });
        return result;
      } catch (error) {
        if (error instanceof TypeError && readKey in data.reads) return data.reads[readKey];
        throw error;
      }
    }
    const operation = await updateLocalData(this.account, (state) => {
      const operation = operationFor(endpoint, method, body, state);
      if (operation) state.queue.push(operation);
      return operation;
    });
    if (operation) {
      trackMutation(endpoint, method);
      this.notify(OFFLINE_CHANGED);
      void this.sync().catch((error) => {
        console.error("[offline] sync failed", error);
        reportError(error, { source: "sync" });
      });
      const view = localView(await readLocalData(this.account));
      if (endpoint === "/api/spendings" && method === "POST") {
        const row = view.resources[operation.resource]!;
        return { id: row.id, spending: { ...row, transaction_date: row.date, split_data: JSON.parse(String(row.split_data)) } };
      }
      if (method === "DELETE") return { success: true };
      if (operation.resource.startsWith("spending:")) {
        const row = view.resources[operation.resource]!;
        return { ...row, transaction_date: row.date, split_data: JSON.parse(String(row.split_data)) };
      }
      if (endpoint.match(/^\/api\/groups\/[^/]+$/)) {
        const row = view.resources[operation.resource]!;
        return { ...row, id: endpoint.split("/").pop(), pendingInvites: [], generatedInvites: [] };
      }
      if (endpoint === "/api/me/onboarding") return view.cache["/api/me"];
      return view.cache[endpoint] || { success: true };
    }
    if (!this.online()) throw new Error("Invitations, membership changes, group creation, and CSV imports require an internet connection.");
    if (data.queue.length) {
      await this.sync();
      if ((await readLocalData(this.account)).queue.length) throw new Error("Resolve pending changes before changing membership or importing data.");
    }
    const result = await this.transport(endpoint, options);
    trackMutation(endpoint, method, result);
    if (endpoint !== "/api/auth/login") await this.refresh();
    return result;
  }

  sync() {
    if (this.running) return this.running;
    this.running = this.performSync().finally(() => { this.running = undefined; });
    return this.running;
  }

  private async performSync() {
    if (!this.online()) return;
    const run = async () => {
      while (this.online()) {
        const op = (await readLocalData(this.account)).queue[0];
        if (!op || op.error) break;
        try {
          const result = await this.transport("/api/offline/sync", {
            method: "POST", body: JSON.stringify(op),
          }) as { current: Row | null };
          await updateLocalData(this.account, (data) => {
            applyOperation(data.snapshot, { ...op, value: result.current });
            data.queue = data.queue.filter((item) => item.id !== op.id);
            data.queue.forEach((item) => {
              if (item.dependsOn === op.id) {
                item.base = result.current;
                delete item.dependsOn;
              }
            });
            delete data.syncError;
          });
          this.notify(OFFLINE_CHANGED);
        } catch (error) {
          console.error("[offline] replay stopped", { resource: op.resource, error });
          reportError(error, { source: "sync", endpoint: "/api/offline/sync", method: "POST" });
          await updateLocalData(this.account, (data) => {
            data.syncError = error instanceof Error ? error.message : "Sync failed";
            const retryable = error instanceof TypeError ||
              (error instanceof SyncError && (error.status >= 500 || [408, 429].includes(error.status)));
            if (!retryable) {
              const failed = data.queue.find((item) => item.id === op.id);
              if (!failed) return;
              failed.error = error instanceof Error ? error.message : "Sync failed";
              failed.errorStatus = error instanceof SyncError ? error.status : undefined;
              failed.conflict = error instanceof SyncError && error.status === 409;
              if (failed.conflict) failed.server = (error as SyncError).current;
            }
          });
          this.notify(OFFLINE_CHANGED);
          break;
        }
      }
      if (this.online() && !(await readLocalData(this.account)).queue.length) await this.refresh();
    };
    if (typeof navigator !== "undefined" && navigator.locks) {
      await navigator.locks.request(`expense-sync:${this.account}`, run);
    } else {
      await run();
    }
  }

  async resolve(id: string, decision: "local" | "server" | "retry") {
    await updateLocalData(this.account, (data) => {
      const op = data.queue.find((item) => item.id === id);
      if (!op) return;
      if (decision === "server") {
        if (op.server !== undefined) applyOperation(data.snapshot, { ...op, value: op.server });
        data.queue = data.queue.filter((item) => item.resource !== op.resource);
      } else {
        if (decision === "local" && op.server !== undefined) op.base = op.server;
        delete op.error;
        delete op.errorStatus;
        delete op.conflict;
        delete op.server;
      }
      delete data.syncError;
    });
    this.notify(OFFLINE_CHANGED);
    this.notify(OFFLINE_REFRESHED);
    await this.sync();
    if (decision === "server" && this.online() && !(await readLocalData(this.account)).queue.length) {
      await this.refresh();
    }
  }

  async resumeAfterSignIn() {
    await updateLocalData(this.account, (data) => {
      for (const op of data.queue) {
        if (op.errorStatus !== 401) continue;
        delete op.error;
        delete op.errorStatus;
      }
    });
    await this.sync();
  }
}
