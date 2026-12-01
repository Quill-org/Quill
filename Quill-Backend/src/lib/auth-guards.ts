import { getAuth } from "@/lib/auth";
import { ContentServiceError } from "@/types/service";

export type StaffRole = "admin" | "editor";

export interface StaffSession {
  user: {
    id: string;
    name: string;
    email: string;
    role: StaffRole;
    image?: string | null;
  };
  sessionId: string;
}

const ALLOWED_STAFF_ROLES = new Set<string>(["admin", "editor"]);

export async function requireStaffApiSession(
  request: Request,
  requiredRole?: StaffRole
): Promise<StaffSession> {
  const session = await getAuth().api.getSession({
    headers: request.headers,
  });

  if (!session?.user) {
    throw new ContentServiceError("UNAUTHORIZED", "Authentication required.");
  }

  const role = String(session.user.role || "editor");
  if (!ALLOWED_STAFF_ROLES.has(role)) {
    throw new ContentServiceError("FORBIDDEN", "Editorial access required.");
  }

  if (requiredRole === "admin" && role !== "admin") {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Administrator privileges required for this action."
    );
  }

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: role as StaffRole,
      image: session.user.image ?? null,
    },
    sessionId: session.session.id,
  };
}
