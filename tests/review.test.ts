import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  REVIEW_INTERVALS_DAYS,
  dueReviewItems,
  isReviewDue,
  recordReviewAnswer,
  recordReviewMiss,
  reviewDueAt,
  reviewItemId,
} from "../src/review/schedule";
import { LanternStore } from "../src/storage/store";
import type { ReviewItem } from "../src/shared/schema";
import { FIXTURE_ROOT } from "./helpers";

const NOW = new Date("2026-12-16T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function item(overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    id: "tour-1:0",
    tourId: "tour-1",
    stopIndex: 0,
    nodeId: "src/ui.ts#submitExpense",
    box: 0,
    dueAt: NOW.toISOString(),
    lapses: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    lastResult: "incorrect",
    ...overrides,
  };
}

describe("spaced review schedule", () => {
  it("uses 1, 3, 7, 16 and 35 day intervals and caps at the last box", () => {
    expect([...REVIEW_INTERVALS_DAYS]).toEqual([1, 3, 7, 16, 35]);
    expect(reviewDueAt(NOW, 0)).toBe(new Date(NOW.getTime() + DAY).toISOString());
    expect(reviewDueAt(NOW, 1)).toBe(new Date(NOW.getTime() + 3 * DAY).toISOString());
    expect(reviewDueAt(NOW, 2)).toBe(new Date(NOW.getTime() + 7 * DAY).toISOString());
    expect(reviewDueAt(NOW, 3)).toBe(new Date(NOW.getTime() + 16 * DAY).toISOString());
    expect(reviewDueAt(NOW, 4)).toBe(new Date(NOW.getTime() + 35 * DAY).toISOString());
    expect(reviewDueAt(NOW, 9)).toBe(reviewDueAt(NOW, 4));
    expect(reviewItemId("tour-1", 2)).toBe("tour-1:2");
  });

  it("records a miss at box 0 due in 1 day, preserving createdAt and counting lapses", () => {
    const first = recordReviewMiss({ tourId: "t1", stopIndex: 2, nodeId: "n1" }, undefined, NOW, "incorrect");
    expect(first).toMatchObject({
      id: "t1:2",
      box: 0,
      lapses: 1,
      createdAt: NOW.toISOString(),
      lastResult: "incorrect",
      dueAt: new Date(NOW.getTime() + DAY).toISOString(),
    });
    const again = recordReviewMiss(
      { tourId: "t1", stopIndex: 2, nodeId: "n1" },
      { ...first, box: 2, createdAt: "2026-01-01T00:00:00.000Z", lapses: 3 },
      NOW,
      "skipped",
    );
    expect(again).toMatchObject({
      box: 0,
      lapses: 4,
      createdAt: "2026-01-01T00:00:00.000Z",
      lastResult: "skipped",
      dueAt: new Date(NOW.getTime() + DAY).toISOString(),
    });
  });

  it("widens intervals on correct review answers and resets on incorrect or skipped answers", () => {
    const base = item({ box: 0, lapses: 1 });
    const correct1 = recordReviewAnswer(base, "correct", NOW);
    expect(correct1).toMatchObject({
      box: 1,
      lapses: 1,
      lastResult: "correct",
      lastReviewedAt: NOW.toISOString(),
      dueAt: new Date(NOW.getTime() + 3 * DAY).toISOString(),
    });
    const correct2 = recordReviewAnswer({ ...base, box: 4 }, "correct", NOW);
    expect(correct2.box).toBe(4);
    expect(correct2.dueAt).toBe(new Date(NOW.getTime() + 35 * DAY).toISOString());

    const wrong = recordReviewAnswer({ ...base, box: 2, lapses: 2 }, "incorrect", NOW);
    expect(wrong).toMatchObject({
      box: 0,
      lapses: 3,
      lastResult: "incorrect",
      lastReviewedAt: NOW.toISOString(),
      dueAt: new Date(NOW.getTime() + DAY).toISOString(),
    });
    const skipped = recordReviewAnswer({ ...base, box: 3, lapses: 1 }, "skipped", NOW);
    expect(skipped).toMatchObject({
      box: 0,
      lapses: 2,
      lastResult: "skipped",
      dueAt: new Date(NOW.getTime() + DAY).toISOString(),
    });
  });

  it("selects due items sorted oldest due first with stable tie-breaks", () => {
    const tieA = item({ id: "t:a", tourId: "t", stopIndex: 1, dueAt: new Date(NOW.getTime() - 1000).toISOString() });
    const tieB = item({ id: "t:b", tourId: "t", stopIndex: 0, dueAt: new Date(NOW.getTime() - 1000).toISOString() });
    const future = item({ id: "f", dueAt: new Date(NOW.getTime() + 1000).toISOString() });
    const invalid = item({ id: "bad", dueAt: "not-a-date" });
    expect(isReviewDue(tieA, NOW)).toBe(true);
    expect(isReviewDue(future, NOW)).toBe(false);
    expect(isReviewDue(invalid, NOW)).toBe(false);
    expect(dueReviewItems([future, tieA, tieB, invalid], NOW).map((entry) => entry.id)).toEqual(["t:b", "t:a"]);
  });
});

describe("review storage", () => {
  it("upserts review items by id and skips malformed entries on load", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-review-store-"));
    tempDirs.push(base);
    const store = LanternStore.forRepo(base, FIXTURE_ROOT);
    const first = recordReviewMiss(
      { tourId: "t1", stopIndex: 0, nodeId: "src/ui.ts#submitExpense" },
      undefined,
      NOW,
      "incorrect",
    );
    store.saveReviewItem(first);
    expect(store.loadReviewItems()).toEqual([first]);

    const updated = recordReviewAnswer(first, "correct", NOW);
    store.saveReviewItem(updated);
    expect(store.loadReviewItems()).toEqual([updated]);

    const dir = path.join(base, "repos", store.repoKey);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "reviews.json"), JSON.stringify([updated, { id: "broken" }, null]));
    expect(store.loadReviewItems()).toEqual([updated]);
  });
});
