"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Globe,
  MousePointerClick,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { apiClient } from "@/lib/api/client";

interface AnalyticsOverview {
  totalContentCount: number;
  publishedContentCount: number;
  draftOrReviewContentCount: number;
  scheduledContentCount: number;
  totalOpportunitiesCount: number;
  openOpportunitiesCount: number;
  closingSoonCount: number;
  activeSubscribersCount: number;
  totalSubscribersCount: number;
  unreadMessagesCount: number;
  outboundClickCount: number;
}

interface TopClickRow {
  entitySlug: string | null;
  clicks: number;
}

interface TopSearchRow {
  searchQuery: string | null;
  searches: number;
}

interface AnalyticsPayload {
  overview: AnalyticsOverview;
  topClicks: TopClickRow[];
  topSearches: TopSearchRow[];
}

const VERCEL_ANALYTICS_URL =
  "https://vercel.com/dawnwealth11-7019s-projects/quill/analytics";

export function AdminAnalyticsView() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAnalytics() {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiClient.get<AnalyticsPayload>("/admin/analytics", {
        cache: "no-store",
      });
      setData(payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load analytics right now."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const payload = await apiClient.get<AnalyticsPayload>("/admin/analytics", {
          cache: "no-store",
        });
        if (active) {
          setData(payload);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load analytics right now."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const overview = data?.overview;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-[24px] font-medium text-[#111827]">
            Visitors &amp; Traffic Analytics
          </h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Real-time Vercel Web Analytics tracking paired with Quill&apos;s live
            platform, search, and outbound click telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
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

      {/* Vercel Web Analytics Banner */}
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
              <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
              Vercel Web Analytics Connected
            </div>
            <h3 className="font-serif text-[20px] font-medium text-[#111827]">
              Live Visitor, Pageview &amp; Referrer Telemetry
            </h3>
            <p className="text-[13px] leading-relaxed text-[#6B7280]">
              The <code className="bg-[#F3F4F6] px-1.5 py-0.5 text-[12px] text-[#111827]">&lt;Analytics /&gt;</code>{" "}
              tracker is active across all Quill pages. Open the Vercel Analytics
              dashboard to inspect unique visitors, top pages, traffic sources,
              countries, devices, and OS breakdowns.
            </p>
          </div>
          <a
            href={VERCEL_ANALYTICS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 border border-[#111827] bg-[#111827] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors shrink-0 self-start md:self-center"
          >
            Open Vercel Analytics
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Outbound Clicks"
          value={overview?.outboundClickCount ?? (loading ? "—" : 0)}
          sublabel="Tracked article & opportunity links"
          icon={<MousePointerClick className="w-4 h-4 text-[#2563EB]" />}
        />
        <MetricCard
          label="Active Subscribers"
          value={overview?.activeSubscribersCount ?? (loading ? "—" : 0)}
          sublabel={`${overview?.totalSubscribersCount ?? 0} total recorded`}
          icon={<Users className="w-4 h-4 text-[#2563EB]" />}
        />
        <MetricCard
          label="Published Content"
          value={overview?.publishedContentCount ?? (loading ? "—" : 0)}
          sublabel={`${overview?.draftOrReviewContentCount ?? 0} in draft or review`}
          icon={<BarChart3 className="w-4 h-4 text-[#2563EB]" />}
        />
        <MetricCard
          label="Open Opportunities"
          value={overview?.openOpportunitiesCount ?? (loading ? "—" : 0)}
          sublabel={`${overview?.closingSoonCount ?? 0} closing soon`}
          icon={<Globe className="w-4 h-4 text-[#2563EB]" />}
        />
      </section>

      {/* Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#E5E7EB] bg-[#FFFFFF]">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#111827]" aria-hidden="true" />
              <h3 className="font-serif text-[18px] font-medium text-[#111827]">
                Top Outbound Clicks
              </h3>
            </div>
            <span className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              All Time
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-[13px] text-[#6B7280]">
              Loading click telemetry...
            </div>
          ) : !data?.topClicks?.length ? (
            <div className="p-6 text-[13px] text-[#6B7280]">
              No outbound clicks recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {data.topClicks.map((row, idx) => (
                <div
                  key={`${row.entitySlug ?? "unknown"}-${idx}`}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-[13px]"
                >
                  <span className="truncate font-medium text-[#111827]">
                    {row.entitySlug || "Unknown target"}
                  </span>
                  <span className="shrink-0 tabular-nums text-[#374151] font-medium">
                    {row.clicks.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-[#E5E7EB] bg-[#FFFFFF]">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#111827]" aria-hidden="true" />
              <h3 className="font-serif text-[18px] font-medium text-[#111827]">
                Top Reader Searches
              </h3>
            </div>
            <span className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              All Time
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-[13px] text-[#6B7280]">
              Loading search telemetry...
            </div>
          ) : !data?.topSearches?.length ? (
            <div className="p-6 text-[13px] text-[#6B7280]">
              No search queries recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {data.topSearches.map((row, idx) => (
                <div
                  key={`${row.searchQuery ?? "empty"}-${idx}`}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-[13px]"
                >
                  <span className="truncate font-medium text-[#111827]">
                    {row.searchQuery || "—"}
                  </span>
                  <span className="shrink-0 tabular-nums text-[#374151] font-medium">
                    {row.searches.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: number | string;
  sublabel: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
          {label}
        </p>
        {icon}
      </div>
      <p className="mt-3 font-serif text-[32px] font-medium leading-none text-[#111827] tabular-nums">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
      <p className="mt-2 text-[12px] text-[#6B7280]">{sublabel}</p>
    </div>
  );
}
