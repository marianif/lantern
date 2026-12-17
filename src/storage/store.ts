import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  glossaryRecordSchema,
  learningPathSchema,
  proposalSetSchema,
  reviewItemSchema,
  teachBackRecordSchema,
  tourProgressSchema,
  tourSchema,
  type GlossaryRecord,
  type LearningPath,
  type ProposalSet,
  type ReviewItem,
  type TeachBackRecord,
  type Tour,
  type TourProgress,
} from "../shared/schema";
import { repoKeyFor } from "./paths";

const currentSchema = z.object({ currentTourId: z.string().nullable() });

function normalizeProgress(raw: unknown): TourProgress | null {
  const parsed = tourProgressSchema.safeParse(raw);
  if (!parsed.success) return null;
  const answers: TourProgress["answers"] = {};
  for (const [key, value] of Object.entries(parsed.data.answers)) {
    const index = Number(key);
    if (!Number.isInteger(index)) return null;
    answers[index] = value;
  }
  return {
    currentStop: parsed.data.currentStop,
    visited: parsed.data.visited,
    answers,
    ...(parsed.data.completed === true ? { completed: true } : {}),
  };
}

export class LanternStore {
  constructor(
    private readonly baseDir: string,
    readonly repoKey: string,
  ) {}

  static forRepo(baseDir: string, root: string): LanternStore {
    return new LanternStore(baseDir, repoKeyFor(root));
  }

  private repoDir(...parts: string[]): string {
    return path.join(this.baseDir, "repos", this.repoKey, ...parts);
  }

  private writeJson(file: string, value: unknown): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
    fs.renameSync(temp, file);
  }

  private readJson(file: string): unknown | null {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  }

  saveProposalSet(set: ProposalSet): void {
    const parsed = proposalSetSchema.parse(set);
    this.writeJson(this.repoDir("proposals.json"), parsed);
  }

  /** Returns null when the file is missing/malformed or (given expectedGraphStamp) the stamp differs. */
  loadProposalSet(expectedGraphStamp?: string): ProposalSet | null {
    const raw = this.readJson(this.repoDir("proposals.json"));
    const parsed = proposalSetSchema.safeParse(raw);
    if (!parsed.success) return null;
    if (expectedGraphStamp !== undefined && parsed.data.graphStamp !== expectedGraphStamp) return null;
    return parsed.data;
  }

  saveTour(tour: Tour): void {
    const parsed = tourSchema.parse(tour);
    this.writeJson(this.repoDir("tours", `${parsed.id}.json`), parsed);
  }

  loadTour(tourId: string): Tour | null {
    const raw = this.readJson(this.repoDir("tours", `${tourId}.json`));
    const parsed = tourSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  listTours(): Tour[] {
    const dir = this.repoDir("tours");
    let names: string[];
    try {
      names = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
    } catch {
      return [];
    }
    const tours: Tour[] = [];
    for (const name of names) {
      const raw = this.readJson(path.join(dir, name));
      const parsed = tourSchema.safeParse(raw);
      if (parsed.success) tours.push(parsed.data);
    }
    return tours.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  saveProgress(progress: Record<string, TourProgress>): void {
    this.writeJson(this.repoDir("progress.json"), progress);
  }

  loadProgress(): Record<string, TourProgress> {
    const raw = this.readJson(this.repoDir("progress.json"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const result: Record<string, TourProgress> = {};
    for (const [tourId, value] of Object.entries(raw as Record<string, unknown>)) {
      const normalized = normalizeProgress(value);
      if (normalized) result[tourId] = normalized;
    }
    return result;
  }

  saveTourProgress(tourId: string, progress: TourProgress): void {
    const all = this.loadProgress();
    all[tourId] = progress;
    this.saveProgress(all);
  }

  loadTourProgress(tourId: string): TourProgress | null {
    return this.loadProgress()[tourId] ?? null;
  }

  getCurrentTourId(): string | null {
    const raw = this.readJson(this.repoDir("current.json"));
    const parsed = currentSchema.safeParse(raw);
    return parsed.success ? parsed.data.currentTourId : null;
  }

  setCurrentTourId(tourId: string | null): void {
    this.writeJson(this.repoDir("current.json"), { currentTourId: tourId });
  }

  saveLearningPath(path: LearningPath): void {
    const parsed = learningPathSchema.parse(path);
    this.writeJson(this.repoDir("learningPaths", `${parsed.id}.json`), parsed);
  }

  loadLearningPath(pathId: string): LearningPath | null {
    const raw = this.readJson(this.repoDir("learningPaths", `${pathId}.json`));
    const parsed = learningPathSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  listLearningPaths(): LearningPath[] {
    const dir = this.repoDir("learningPaths");
    let names: string[];
    try {
      names = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
    } catch {
      return [];
    }
    const paths: LearningPath[] = [];
    for (const name of names) {
      const raw = this.readJson(path.join(dir, name));
      const parsed = learningPathSchema.safeParse(raw);
      if (parsed.success) paths.push(parsed.data);
    }
    return paths.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  loadReviewItems(): ReviewItem[] {
    const raw = this.readJson(this.repoDir("reviews.json"));
    if (!Array.isArray(raw)) return [];
    const items: ReviewItem[] = [];
    for (const entry of raw) {
      const parsed = reviewItemSchema.safeParse(entry);
      if (parsed.success) items.push(parsed.data);
    }
    return items;
  }

  saveReviewItem(item: ReviewItem): void {
    const parsed = reviewItemSchema.parse(item);
    const all = this.loadReviewItems();
    const index = all.findIndex((existing) => existing.id === parsed.id);
    if (index >= 0) all[index] = parsed;
    else all.push(parsed);
    this.writeJson(this.repoDir("reviews.json"), all);
  }

  saveGlossary(tourId: string, record: GlossaryRecord): void {
    const parsed = glossaryRecordSchema.parse(record);
    this.writeJson(this.repoDir("glossaries", `${tourId}.json`), parsed);
  }

  loadGlossary(tourId: string): GlossaryRecord | null {
    const raw = this.readJson(this.repoDir("glossaries", `${tourId}.json`));
    const parsed = glossaryRecordSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  saveTeachBack(tourId: string, record: TeachBackRecord): void {
    const parsed = teachBackRecordSchema.parse(record);
    this.writeJson(this.repoDir("teachBacks", `${tourId}.json`), parsed);
  }

  loadTeachBack(tourId: string): TeachBackRecord | null {
    const raw = this.readJson(this.repoDir("teachBacks", `${tourId}.json`));
    const parsed = teachBackRecordSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
}