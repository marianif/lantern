import type { ReviewItem } from "../shared/schema";

/** Spaced-review intervals in days; box is the index of the interval used for the next due date. */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 16, 35] as const;
/** Maximum stops in one Review due mini-tour. */
export const REVIEW_MAX_ITEMS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewTarget {
  tourId: string;
  stopIndex: number;
  nodeId: string;
}

export type MissResult = "incorrect" | "skipped";

export function reviewItemId(tourId: string, stopIndex: number): string {
  return `${tourId}:${stopIndex}`;
}

export function reviewDueAt(now: Date, box: number): string {
  const index = Math.min(Math.max(0, box), REVIEW_INTERVALS_DAYS.length - 1);
  const days = REVIEW_INTERVALS_DAYS[index] ?? 1;
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

/** A question answered wrong or skipped on a tour enters review due in 1 day at box 0. */
export function recordReviewMiss(
  target: ReviewTarget,
  existing: ReviewItem | undefined,
  now: Date,
  result: MissResult,
): ReviewItem {
  return {
    id: reviewItemId(target.tourId, target.stopIndex),
    tourId: target.tourId,
    stopIndex: target.stopIndex,
    nodeId: target.nodeId,
    box: 0,
    dueAt: reviewDueAt(now, 0),
    lapses: (existing?.lapses ?? 0) + 1,
    createdAt: existing?.createdAt ?? now.toISOString(),
    lastResult: result,
  };
}

/** Correct answers widen the interval; incorrect/skipped answers reset to box 0 and due +1 day. */
export function recordReviewAnswer(
  item: ReviewItem,
  result: "correct" | "incorrect" | "skipped",
  now: Date,
): ReviewItem {
  if (result === "correct") {
    const box = Math.min(item.box + 1, REVIEW_INTERVALS_DAYS.length - 1);
    return {
      ...item,
      box,
      dueAt: reviewDueAt(now, box),
      lastReviewedAt: now.toISOString(),
      lastResult: "correct",
    };
  }
  return {
    ...item,
    box: 0,
    dueAt: reviewDueAt(now, 0),
    lapses: item.lapses + 1,
    lastReviewedAt: now.toISOString(),
    lastResult: result,
  };
}

export function isReviewDue(item: ReviewItem, now: Date): boolean {
  const due = Date.parse(item.dueAt);
  return Number.isFinite(due) && due <= now.getTime();
}

/** Due items sorted oldest due first, with stable tie-breakers. */
export function dueReviewItems(items: readonly ReviewItem[], now: Date): ReviewItem[] {
  return items
    .filter((item) => isReviewDue(item, now))
    .sort(
      (a, b) =>
        Date.parse(a.dueAt) - Date.parse(b.dueAt) ||
        a.tourId.localeCompare(b.tourId) ||
        a.stopIndex - b.stopIndex ||
        a.id.localeCompare(b.id),
    );
}
