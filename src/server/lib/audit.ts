import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { auditLogs } from "@/server/db/schema";
import { sanitizeAuditDetails } from "@/server/lib/validation/admin";

export async function logAuditEvent(params: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}) {
  try {
    await getDb().insert(auditLogs).values({
      id: `aud_${crypto.randomUUID()}`,
      actorUserId: params.actorUserId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      details: sanitizeAuditDetails(params.details),
    });
  } catch (err) {
    console.error("[Audit log failed]", err);
  }
}
