import type { AdminUserAccountStatus } from "@/types/admin";
import type { AuthRole } from "@/types/auth";

const ROLE_STYLES: Record<AuthRole, string> = {
  reader: "border-[#E5E7EB] bg-[#F9FAFB] text-[#374151]",
  writer: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
  editor: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
  admin: "border-[#111827] bg-[#111827] text-[#FFFFFF]",
};

const ACCOUNT_STATUS_STYLES: Record<AdminUserAccountStatus, string> = {
  active: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
  suspended: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
};

export function RoleBadge({ role }: { role: AuthRole }) {
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}

export function AccountStatusBadge({ status }: { status: AdminUserAccountStatus }) {
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${ACCOUNT_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function formatAdminDateTime(raw: string | null | undefined): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}
