import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LanternStore } from "../src/storage/store";
import { repoKeyFor } from "../src/storage/paths";
import type { LearningPath, ProposalSet, Tour, TourProgress } from "../src/shared/schema";
import { loadFixtureGraph } from "./helpers";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function makeTour(id: string, createdAt: string): Tour {
  return {
    schemaVersion: 1,
    id,
    repoKey: "0123456789abcdef",
    graphStamp: "7c6e1052fff45890",
    title: "How an expense is saved",
    goal: "Follow an expense.",
    goalSource: "proposal",
    createdAt,
    stops: [
      {
        order: 0,
        nodeId: "src/ui.ts#submitExpense",
        path: "src/ui.ts",
        span: "L3-L6",
        name: "submitExpense",
        kind: "function",
        title: "Entry",
        why: "Start here.",
        relationFromPrevious: null,
        question: { prompt: "Where do we go next?", options: ["saveExpense", "unrelated"], correctIndex: 0, explanation: "It calls saveExpense." },
      },
      {
        order: 1,
        nodeId: "src/store.ts#saveExpense",
        path: "src/store.ts",
        span: "L3-L6",
        name: "saveExpense",
        kind: "function",
        title: "Save",
        why: "It saves.",
        relationFromPrevious: "calls",
      },
      {
        order: 2,
        nodeId: "src/model.ts#Expense",
        path: "src/model.ts",
        span: "L1-L4",
        name: "Expense",
        kind: "interface",
        title: "Model",
        why: "The shape.",
        relationFromPrevious: "conceptual",
        jumpNote: "The saved object conforms to this interface.",
      },
    ],
  };
}

function makeProposalSet(graphStamp = "7c6e1052fff45890"): ProposalSet {
  return {
    graphStamp,
    generatedAt: "2026-12-15T12:00:00.000Z",
    flows: [
      { id: "11111111-1111-4111-8111-111111111111", title: "Save an expense", goal: "Submit to model.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
      { id: "22222222-2222-4222-8222-222222222222", title: "Report", goal: "Format total.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
      { id: "33333333-3333-4333-8333-333333333333", title: "Model", goal: "The Expense shape.", startNodeId: "src/model.ts#Expense", startPath: "src/model.ts" },
    ],
  };
}

describe("repoKeyFor", () => {
  it("is a 16-hex key stable for the same real path and symlink", () => {
    const root = tempDir("lantern-key-");
    const key = repoKeyFor(root);
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(repoKeyFor(root)).toBe(key);
    const link = path.join(tempDir("lantern-link-"), "repo");
    try {
      fs.symlinkSync(root, link);
      expect(repoKeyFor(link)).toBe(key);
    } catch {
      // symlinks unavailable: realpath behaviour already covered by the stable test
    }
  });
});

describe("LanternStore", () => {
  it("writes under repos/<repoKey>/ and round-trips proposals, tours and current", () => {
    const base = tempDir("lantern-store-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    expect(store.repoKey).toBe(repoKeyFor(root));

    const set = makeProposalSet();
    store.saveProposalSet(set);
    expect(store.loadProposalSet()).toEqual(set);
    expect(store.loadProposalSet("7c6e1052fff45890")).toEqual(set);
    expect(store.loadProposalSet("different-stamp")).toBeNull();
    expect(fs.existsSync(path.join(base, "repos", store.repoKey, "proposals.json"))).toBe(true);

    const newer = makeTour("tour-new", "2026-12-15T12:00:00.000Z");
    const older = makeTour("tour-old", "2026-12-14T12:00:00.000Z");
    store.saveTour(older);
    store.saveTour(newer);
    expect(store.loadTour("tour-new")).toEqual(newer);
    expect(store.loadTour("missing")).toBeNull();
    expect(store.listTours().map((t) => t.id)).toEqual(["tour-new", "tour-old"]);
    expect(fs.existsSync(path.join(base, "repos", store.repoKey, "tours", "tour-new.json"))).toBe(true);

    expect(store.getCurrentTourId()).toBeNull();
    store.setCurrentTourId("tour-new");
    expect(store.getCurrentTourId()).toBe("tour-new");
    store.setCurrentTourId(null);
    expect(store.getCurrentTourId()).toBeNull();
  });

  it("round-trips progress per tour and normalizes numeric answer keys", () => {
    const base = tempDir("lantern-progress-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    const progress: TourProgress = {
      currentStop: 1,
      visited: [0, 1],
      answers: { 0: { chosenIndex: 0, correct: true } },
    };
    store.saveTourProgress("tour-a", progress);
    expect(store.loadTourProgress("tour-a")).toEqual(progress);
    expect(store.loadTourProgress("tour-b")).toBeNull();

    const progress2: TourProgress = { currentStop: 0, visited: [], answers: {} };
    store.saveProgress({ "tour-a": progress, "tour-b": progress2 });
    expect(store.loadProgress()).toEqual({ "tour-a": progress, "tour-b": progress2 });

    // malformed entries are skipped, valid ones survive
    const progressFile = path.join(base, "repos", store.repoKey, "progress.json");
    fs.writeFileSync(progressFile, JSON.stringify({ "tour-a": progress, broken: { currentStop: "x" }, "tour-c": { currentStop: 0, visited: [], answers: {} } }));
    expect(Object.keys(store.loadProgress()).sort()).toEqual(["tour-a", "tour-c"]);
  });

  it("returns null or skips malformed JSON files instead of throwing", () => {
    const base = tempDir("lantern-bad-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    const repoDir = path.join(base, "repos", store.repoKey);
    fs.mkdirSync(path.join(repoDir, "tours"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, "proposals.json"), "{broken");
    fs.writeFileSync(path.join(repoDir, "tours", "bad.json"), "{broken");
    fs.writeFileSync(path.join(repoDir, "tours", "wrong.json"), JSON.stringify({ schemaVersion: 2 }));
    fs.writeFileSync(path.join(repoDir, "progress.json"), "{broken");
    fs.writeFileSync(path.join(repoDir, "current.json"), JSON.stringify({ currentTourId: 42 }));
    expect(store.loadProposalSet()).toBeNull();
    expect(store.listTours()).toEqual([]);
    expect(store.loadProgress()).toEqual({});
    expect(store.getCurrentTourId()).toBeNull();
  });

  it("removes an existing tour when it is saved again (same id overwrite)", () => {
    const base = tempDir("lantern-overwrite-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    const tour = makeTour("same-id", "2026-12-15T12:00:00.000Z");
    store.saveTour(tour);
    store.saveTour({ ...tour, title: "Updated title" });
    expect(store.listTours()).toHaveLength(1);
    expect(store.loadTour("same-id")?.title).toBe("Updated title");
  });

  it("migrates legacy openCodeSessionId tours to agentSession and round-trips generic sessions", () => {
    const base = tempDir("lantern-migrate-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    const toursDir = path.join(base, "repos", store.repoKey, "tours");
    fs.mkdirSync(toursDir, { recursive: true });
    const legacy = { ...makeTour("legacy", "2026-12-15T12:00:00.000Z"), openCodeSessionId: "ses_old" };
    fs.writeFileSync(path.join(toursDir, "legacy.json"), JSON.stringify(legacy));
    const loaded = store.loadTour("legacy");
    expect(loaded?.agentSession).toEqual({ backend: "opencode", sessionId: "ses_old" });
    expect(loaded).not.toHaveProperty("openCodeSessionId");

    store.saveTour(loaded!);
    const raw = JSON.parse(fs.readFileSync(path.join(toursDir, "legacy.json"), "utf8")) as Record<string, unknown>;
    expect(raw.agentSession).toEqual({ backend: "opencode", sessionId: "ses_old" });
    expect(raw.openCodeSessionId).toBeUndefined();

    const codexTour: Tour = {
      ...makeTour("codex-tour", "2026-12-15T12:00:00.000Z"),
      agentSession: { backend: "codex", sessionId: "thr_1" },
    };
    store.saveTour(codexTour);
    expect(store.loadTour("codex-tour")?.agentSession).toEqual({ backend: "codex", sessionId: "thr_1" });
  });

  it("saves, lists and loads learning paths and teach-back records", () => {
    const base = tempDir("lantern-paths-");
    const root = tempDir("lantern-repo-");
    const store = LanternStore.forRepo(base, root);
    const path: LearningPath = {
      id: "path-old",
      repoKey: store.repoKey,
      createdAt: "2026-12-15T12:00:00.000Z",
      title: "Main flows of this repository",
      goal: "Walk 2 real flows in dependency order, then explain the system back in your own words.",
      steps: [
        { id: "a", title: "Entry", goal: "Start.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
        { id: "b", title: "Save", goal: "Save.", startNodeId: "src/store.ts#saveExpense", startPath: "src/store.ts" },
      ],
    };
    const newer: LearningPath = { ...path, id: "path-new", createdAt: "2026-12-16T12:00:00.000Z", steps: [{ ...path.steps[0], tourId: "tour-1" }, path.steps[1]] };
    store.saveLearningPath(path);
    store.saveLearningPath(newer);
    expect(store.loadLearningPath("path-old")).toEqual(path);
    expect(store.loadLearningPath("missing")).toBeNull();
    expect(store.listLearningPaths().map((item) => item.id)).toEqual(["path-new", "path-old"]);

    store.saveTeachBack("tour-1", { response: "It saves.", feedback: "**Strong**", submittedAt: "2026-12-16T12:00:00.000Z" });
    expect(store.loadTeachBack("tour-1")).toEqual({
      response: "It saves.",
      feedback: "**Strong**",
      submittedAt: "2026-12-16T12:00:00.000Z",
    });
    expect(store.loadTeachBack("missing")).toBeNull();
  });
});