import { insert } from "./db.js";
import { nowIso, uid } from "./util.js";
import type { Request } from "express";

export async function audit(req: Request | null, action: string, entityType?: string, entityId?: string, details?: unknown) {
  await insert("audit_logs", {
    id: uid("al_"), actor_id: req?.user?.id ?? null, actor_role: req?.user?.role ?? "system", action,
    entity_type: entityType ?? null, entity_id: entityId ?? null,
    details_json: details === undefined ? null : JSON.stringify(details), ip: req?.ip ?? null, created_at: nowIso(),
  });
}
