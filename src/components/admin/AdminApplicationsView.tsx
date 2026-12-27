"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { apiClient } from "@/lib/api/client";

interface MessageRow {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "new" | "read" | "resolved";
  createdAt: string;
}

export function AdminApplicationsView() {
  const [rows, setRows] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const all = await apiClient.get<MessageRow[]>("/admin/messages", {
          cache: "no-store",
        });
        if (active) {
          setRows(
            all.filter((m) => m.subject.startsWith("[WRITER APPLICATION]"))
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load writer applications."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const all = await apiClient.get<MessageRow[]>("/admin/messages", {
        cache: "no-store",
      });
      setRows(all.filter((m) => m.subject.startsWith("[WRITER APPLICATION]")));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load writer applications."
      );
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(id: string, status: "read" | "resolved") {
    setUpdatingId(id);
    try {
      await apiClient.patch("/admin/messages", { id, status });
      setRows((prev) =>
        prev.map((row) => (row.id === id ? { ...row, status } : row))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update status."
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-[24px] font-medium text-[#111827]">
            Writer Applications
          </h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Contributor applications submitted through the &ldquo;Become a
            Writer&rdquo; form.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-60 transition-colors self-start cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 text-[13px] text-[#6B7280]">
          Loading applications...
        </div>
      ) : rows.length === 0 ? (
        <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 text-[13px] text-[#6B7280]">
          No writer applications received yet.
        </div>
      ) : (
        <div className="space-y-5">
          {rows.map((app) => (
            <article
              key={app.id}
              className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
                    {app.status}
                  </p>
                  <h3 className="mt-1 font-serif text-[20px] font-medium text-[#111827]">
                    {app.subject.replace(/^\[WRITER APPLICATION\]\s*/, "")}
                  </h3>
                  <p className="mt-1 text-[13px] text-[#6B7280]">
                    {app.name} &middot; {app.email} &middot;{" "}
                    {new Date(app.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  {app.status === "new" && (
                    <button
                      type="button"
                      disabled={updatingId === app.id}
                      onClick={() => void updateStatus(app.id, "read")}
                      className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                  {app.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={updatingId === app.id}
                      onClick={() => void updateStatus(app.id, "resolved")}
                      className="border border-[#111827] bg-[#111827] px-3 py-1.5 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 cursor-pointer"
                    >
                      Mark Reviewed
                    </button>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[#374151]">
                {app.message}
              </pre>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
