import { sql, type SQL } from "drizzle-orm";

export interface EditorialTransitionExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: SQL
  ): Promise<{ rows: TRow[] }>;
}

export interface AtomicSubmissionResult extends Record<string, unknown> {
  content_id: string | null;
  review_id: string | null;
  round_number: number | null;
}

export interface AtomicBeginReviewResult extends Record<string, unknown> {
  content_id: string | null;
  from_status: string | null;
  review_id: string | null;
}

export interface AtomicReviewUpdateResult extends Record<string, unknown> {
  content_id: string | null;
  round_number: number | null;
  review_id: string | null;
}

export function buildSubmitOrResubmitCteQuery(params: {
  contentId: string;
  userId: string;
  expectedStatus: "draft" | "revision_requested";
  reviewId: string;
  writerNote: string | null;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH updated_content AS (
      UPDATE contents
      SET status = 'submitted',
          updated_at = NOW()
      WHERE id = ${params.contentId}
        AND created_by_user_id = ${params.userId}
        AND status = ${params.expectedStatus}
      RETURNING id, created_by_user_id
    ),
    inserted_review AS (
      INSERT INTO editorial_reviews (
        id,
        content_id,
        round_number,
        writer_user_id,
        status,
        writer_note,
        submitted_at,
        created_at,
        updated_at
      )
      SELECT
        ${params.reviewId},
        uc.id,
        COALESCE(
          (
            SELECT MAX(er.round_number)
            FROM editorial_reviews er
            WHERE er.content_id = uc.id
          ),
          0
        ) + 1,
        ${params.userId},
        'submitted',
        ${params.writerNote},
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz
      FROM updated_content uc
      RETURNING id, round_number
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT id FROM inserted_review) AS review_id,
      (SELECT round_number FROM inserted_review) AS round_number
  `;
}

export function buildBeginReviewCteQuery(params: {
  submissionId: string;
  actorUserId: string;
  fallbackReviewId: string;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH target_content AS (
      SELECT id, status, created_by_user_id, created_at
      FROM contents
      WHERE id = ${params.submissionId}
        AND status IN ('submitted', 'in_review')
        AND (
          created_by_user_id IS NULL
          OR created_by_user_id <> ${params.actorUserId}
        )
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number, er.reviewer_user_id, er.review_started_at
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        tc.status AS from_status,
        tc.created_by_user_id,
        tc.created_at,
        lr.id AS round_id
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
      WHERE
        tc.status = 'submitted'
        OR (
          tc.status = 'in_review'
          AND (lr.reviewer_user_id IS NULL OR lr.reviewer_user_id = ${params.actorUserId})
        )
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'in_review',
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'in_review',
          reviewer_user_id = ${params.actorUserId},
          review_started_at = COALESCE(er.review_started_at, ${nowIso}::timestamptz),
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    ),
    inserted_review AS (
      INSERT INTO editorial_reviews (
        id,
        content_id,
        round_number,
        writer_user_id,
        reviewer_user_id,
        status,
        submitted_at,
        review_started_at,
        created_at,
        updated_at
      )
      SELECT
        ${params.fallbackReviewId},
        g.content_id,
        1,
        g.created_by_user_id,
        ${params.actorUserId},
        'in_review',
        g.created_at,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE g.round_id IS NULL
      RETURNING id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT from_status FROM guard) AS from_status,
      COALESCE(
        (SELECT id FROM updated_review),
        (SELECT id FROM inserted_review)
      ) AS review_id
  `;
}

export function buildReleaseReviewCteQuery(params: {
  submissionId: string;
  actorUserId: string;
  isAdmin: boolean;
}): SQL {
  return sql`
    WITH target_content AS (
      SELECT id
      FROM contents
      WHERE id = ${params.submissionId}
        AND status = 'in_review'
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number, er.reviewer_user_id
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        lr.id AS round_id,
        lr.round_number
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
      WHERE
        lr.id IS NULL
        OR lr.reviewer_user_id IS NULL
        OR lr.reviewer_user_id = ${params.actorUserId}
        OR ${params.isAdmin} = TRUE
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'submitted',
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'submitted',
          reviewer_user_id = NULL,
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT round_number FROM guard) AS round_number,
      (SELECT id FROM updated_review) AS review_id
  `;
}

export function buildRequestRevisionsCteQuery(params: {
  submissionId: string;
  actorUserId: string;
  isAdmin: boolean;
  feedback: string;
  internalNotes: string | null;
  fallbackReviewId: string;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH target_content AS (
      SELECT id, created_by_user_id, created_at
      FROM contents
      WHERE id = ${params.submissionId}
        AND status = 'in_review'
        AND (
          created_by_user_id IS NULL
          OR created_by_user_id <> ${params.actorUserId}
        )
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number, er.reviewer_user_id
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        tc.created_by_user_id,
        tc.created_at,
        lr.id AS round_id,
        COALESCE(lr.round_number, 1) AS round_number
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
      WHERE
        lr.id IS NULL
        OR lr.reviewer_user_id IS NULL
        OR lr.reviewer_user_id = ${params.actorUserId}
        OR ${params.isAdmin} = TRUE
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'revision_requested',
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'revision_requested',
          reviewer_user_id = ${params.actorUserId},
          feedback = ${params.feedback},
          internal_notes = ${params.internalNotes},
          review_started_at = COALESCE(er.review_started_at, ${nowIso}::timestamptz),
          reviewed_at = ${nowIso}::timestamptz,
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    ),
    inserted_review AS (
      INSERT INTO editorial_reviews (
        id,
        content_id,
        round_number,
        writer_user_id,
        reviewer_user_id,
        status,
        feedback,
        internal_notes,
        submitted_at,
        review_started_at,
        reviewed_at,
        created_at,
        updated_at
      )
      SELECT
        ${params.fallbackReviewId},
        g.content_id,
        1,
        g.created_by_user_id,
        ${params.actorUserId},
        'revision_requested',
        ${params.feedback},
        ${params.internalNotes},
        g.created_at,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE g.round_id IS NULL
      RETURNING id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT round_number FROM guard) AS round_number,
      COALESCE(
        (SELECT id FROM updated_review),
        (SELECT id FROM inserted_review)
      ) AS review_id
  `;
}

export function buildApproveSubmissionCteQuery(params: {
  submissionId: string;
  actorUserId: string;
  isAdmin: boolean;
  feedback: string | null;
  internalNotes: string | null;
  fallbackReviewId: string;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH target_content AS (
      SELECT id, created_by_user_id, created_at
      FROM contents
      WHERE id = ${params.submissionId}
        AND status = 'in_review'
        AND (
          created_by_user_id IS NULL
          OR created_by_user_id <> ${params.actorUserId}
        )
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number, er.reviewer_user_id
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        tc.created_by_user_id,
        tc.created_at,
        lr.id AS round_id,
        COALESCE(lr.round_number, 1) AS round_number
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
      WHERE
        lr.id IS NULL
        OR lr.reviewer_user_id IS NULL
        OR lr.reviewer_user_id = ${params.actorUserId}
        OR ${params.isAdmin} = TRUE
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'approved',
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'approved',
          reviewer_user_id = COALESCE(er.reviewer_user_id, ${params.actorUserId}),
          approved_by_user_id = ${params.actorUserId},
          feedback = COALESCE(${params.feedback}, er.feedback),
          internal_notes = COALESCE(${params.internalNotes}, er.internal_notes),
          review_started_at = COALESCE(er.review_started_at, ${nowIso}::timestamptz),
          reviewed_at = ${nowIso}::timestamptz,
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    ),
    inserted_review AS (
      INSERT INTO editorial_reviews (
        id,
        content_id,
        round_number,
        writer_user_id,
        reviewer_user_id,
        approved_by_user_id,
        status,
        feedback,
        internal_notes,
        submitted_at,
        review_started_at,
        reviewed_at,
        created_at,
        updated_at
      )
      SELECT
        ${params.fallbackReviewId},
        g.content_id,
        1,
        g.created_by_user_id,
        ${params.actorUserId},
        ${params.actorUserId},
        'approved',
        ${params.feedback},
        ${params.internalNotes},
        g.created_at,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz,
        ${nowIso}::timestamptz
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE g.round_id IS NULL
      RETURNING id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT round_number FROM guard) AS round_number,
      COALESCE(
        (SELECT id FROM updated_review),
        (SELECT id FROM inserted_review)
      ) AS review_id
  `;
}

export function buildPublishSubmissionCteQuery(params: {
  submissionId: string;
  actorUserId: string;
  isAdmin: boolean;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH target_content AS (
      SELECT id
      FROM contents
      WHERE id = ${params.submissionId}
        AND status = 'approved'
        AND (
          ${params.isAdmin} = TRUE
          OR created_by_user_id IS NULL
          OR created_by_user_id <> ${params.actorUserId}
        )
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        lr.id AS round_id,
        lr.round_number
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'published',
          published_at = COALESCE(c.published_at, ${nowIso}::timestamptz),
          scheduled_for = NULL,
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id, c.published_at
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'published',
          published_by_user_id = ${params.actorUserId},
          published_at = uc.published_at,
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT round_number FROM guard) AS round_number,
      (SELECT id FROM updated_review) AS review_id
  `;
}

export function buildArchiveSubmissionCteQuery(params: {
  submissionId: string;
}): SQL {
  return sql`
    WITH target_content AS (
      SELECT id
      FROM contents
      WHERE id = ${params.submissionId}
        AND status = 'published'
      FOR UPDATE
    ),
    latest_round AS (
      SELECT er.id, er.round_number
      FROM editorial_reviews er
      WHERE er.content_id = (SELECT id FROM target_content)
      ORDER BY er.round_number DESC
      LIMIT 1
      FOR UPDATE
    ),
    guard AS (
      SELECT
        tc.id AS content_id,
        lr.id AS round_id,
        lr.round_number
      FROM target_content tc
      LEFT JOIN latest_round lr ON TRUE
    ),
    updated_content AS (
      UPDATE contents c
      SET status = 'archived',
          updated_at = NOW()
      FROM guard g
      WHERE c.id = g.content_id
      RETURNING c.id
    ),
    updated_review AS (
      UPDATE editorial_reviews er
      SET status = 'archived',
          updated_at = NOW()
      FROM guard g
      INNER JOIN updated_content uc ON uc.id = g.content_id
      WHERE er.id = g.round_id
      RETURNING er.id
    )
    SELECT
      (SELECT id FROM updated_content) AS content_id,
      (SELECT round_number FROM guard) AS round_number,
      (SELECT id FROM updated_review) AS review_id
  `;
}
