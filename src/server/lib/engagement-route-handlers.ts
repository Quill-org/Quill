import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  engagementTargetSchema,
  findForbiddenEngagementFields,
  parseEngagementDeleteQuery,
  parseEngagementListQuery,
  parseEngagementStatusQuery,
} from "@/server/lib/validation/engagement";
import {
  addSavedEngagement,
  getSavedEngagementStatus,
  listSavedEngagement,
  removeSavedEngagement,
  type SavedCollectionKind,
} from "@/server/services/engagement.service";
import { ContentServiceError } from "@/server/types/service";

const LABELS: Record<SavedCollectionKind, { noun: string; stateKey: string; idKey: string }> = {
  bookmark: { noun: "bookmark", stateKey: "bookmarked", idKey: "bookmarkId" },
  favorite: { noun: "favorite", stateKey: "favorited", idKey: "favoriteId" },
};

export function createSavedCollectionHandlers(kind: SavedCollectionKind) {
  const { noun } = LABELS[kind];

  async function GET(request: Request) {
    try {
      const authSession = await requireAuthenticatedSession(request, {
        requireVerifiedEmail: true,
        authoritative: true,
      });

      const { searchParams } = new URL(request.url);
      const parsed = parseEngagementListQuery(searchParams);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.message,
          parsed.details
        );
      }

      const result = await listSavedEngagement(
        kind,
        authSession.user.id,
        parsed.data
      );
      return apiSuccess(result);
    } catch (err) {
      return apiError(err);
    }
  }

  async function POST(request: Request) {
    try {
      const authSession = await requireAuthenticatedSession(request, {
        requireVerifiedEmail: true,
        authoritative: true,
      });

      const ip = getClientIp(request);
      const rl = await checkRateLimit(
        `engagement-${kind}:${authSession.user.id}:${ip}`,
        60,
        300
      );
      if (!rl.allowed) {
        throw new ContentServiceError(
          "RATE_LIMITED",
          `Too many ${noun} updates. Please wait briefly before trying again.`
        );
      }

      const body = await parseJsonBody(request, 2048);
      const forbidden = findForbiddenEngagementFields(body);
      if (forbidden.length > 0) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          `Fields (${forbidden.join(", ")}) cannot be set by the client.`
        );
      }

      const parsed = engagementTargetSchema.safeParse(body);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message || `Invalid ${noun} request.`,
          parsed.error.flatten()
        );
      }

      const item = await addSavedEngagement(
        kind,
        authSession.user.id,
        parsed.data
      );
      return apiSuccess(
        kind === "bookmark" ? { bookmark: item } : { favorite: item },
        201
      );
    } catch (err) {
      return apiError(err);
    }
  }

  async function DELETE(request: Request) {
    try {
      const authSession = await requireAuthenticatedSession(request, {
        requireVerifiedEmail: true,
        authoritative: true,
      });

      const ip = getClientIp(request);
      const rl = await checkRateLimit(
        `engagement-${kind}:${authSession.user.id}:${ip}`,
        60,
        300
      );
      if (!rl.allowed) {
        throw new ContentServiceError(
          "RATE_LIMITED",
          `Too many ${noun} updates. Please wait briefly before trying again.`
        );
      }

      const { searchParams } = new URL(request.url);
      const parsed = parseEngagementDeleteQuery(searchParams);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.message,
          parsed.details
        );
      }

      const result = await removeSavedEngagement(
        kind,
        authSession.user.id,
        parsed.data
      );
      return apiSuccess(result);
    } catch (err) {
      return apiError(err);
    }
  }

  return { GET, POST, DELETE };
}

export function createSavedStatusHandler(kind: SavedCollectionKind) {
  const { stateKey, idKey } = LABELS[kind];

  return async function GET(request: Request) {
    try {
      const authSession = await requireAuthenticatedSession(request, {
        requireVerifiedEmail: true,
        authoritative: true,
      });

      const { searchParams } = new URL(request.url);
      const parsed = parseEngagementStatusQuery(searchParams);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.message,
          parsed.details
        );
      }

      const status = await getSavedEngagementStatus(
        kind,
        authSession.user.id,
        parsed.data
      );
      return apiSuccess({
        [stateKey]: status.saved,
        [idKey]: status.id,
      });
    } catch (err) {
      return apiError(err);
    }
  };
}
