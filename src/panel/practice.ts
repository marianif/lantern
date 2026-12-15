import type { PracticeTarget, PracticeTask } from "../shared/messages";
import type { Tour } from "../shared/schema";
import { neighbors, type GraphSnapshot } from "../trail/graph";

const MAX_ACCEPTED_TARGETS = 20;

function uniqueTargets(list: PracticeTarget[]): PracticeTarget[] {
  const seen = new Set<string>();
  const result: PracticeTarget[] = [];
  for (const item of list) {
    if (!item.path || !item.span || seen.has(item.nodeId)) continue;
    seen.add(item.nodeId);
    result.push(item);
    if (result.length >= MAX_ACCEPTED_TARGETS) break;
  }
  return result;
}

/**
 * Deterministic, agent-free practice task for a stop. Priority:
 * incoming calls → incoming references → outgoing calls → outgoing references →
 * place the cursor on the stop's own definition (always available fallback).
 */
export function buildPracticeTask(
  tour: Tour,
  stopIndex: number,
  snapshot: GraphSnapshot | null,
): PracticeTask | null {
  const stop = tour.stops[stopIndex];
  if (!stop) return null;

  if (snapshot) {
    try {
      const around = neighbors(snapshot, stop.nodeId, { direction: "both" }).filter(
        (item) => item.node.id !== stop.nodeId && item.node.path && item.node.span,
      );
      const incomingCalls = around
        .filter((item) => item.direction === "in" && item.relation === "calls")
        .map((item) => ({
          nodeId: item.node.id,
          name: item.node.name,
          path: item.node.path,
          span: item.node.span,
        }));
      if (incomingCalls.length > 0) {
        const accepted = uniqueTargets(incomingCalls);
        if (accepted.length > 0) {
          return {
            kind: "find-caller",
            prompt: `Find a caller of ${stop.name} and place your cursor on it in the editor.`,
            accepted,
          };
        }
      }
      const incomingRefs = around
        .filter((item) => item.direction === "in" && item.relation === "references")
        .map((item) => ({
          nodeId: item.node.id,
          name: item.node.name,
          path: item.node.path,
          span: item.node.span,
        }));
      if (incomingRefs.length > 0) {
        const accepted = uniqueTargets(incomingRefs);
        if (accepted.length > 0) {
          return {
            kind: "find-reference",
            prompt: `Find a symbol that references ${stop.name} and place your cursor on it in the editor.`,
            accepted,
          };
        }
      }
      const outgoingCalls = around
        .filter((item) => item.direction === "out" && item.relation === "calls")
        .map((item) => ({
          nodeId: item.node.id,
          name: item.node.name,
          path: item.node.path,
          span: item.node.span,
        }));
      if (outgoingCalls.length > 0) {
        const accepted = uniqueTargets(outgoingCalls);
        if (accepted.length > 0) {
          return {
            kind: "find-callee",
            prompt: `Find a symbol that ${stop.name} calls and place your cursor on it in the editor.`,
            accepted,
          };
        }
      }
      const outgoingRefs = around
        .filter((item) => item.direction === "out" && item.relation === "references")
        .map((item) => ({
          nodeId: item.node.id,
          name: item.node.name,
          path: item.node.path,
          span: item.node.span,
        }));
      if (outgoingRefs.length > 0) {
        const accepted = uniqueTargets(outgoingRefs);
        if (accepted.length > 0) {
          return {
            kind: "find-reference",
            prompt: `Find a symbol that ${stop.name} references and place your cursor on it in the editor.`,
            accepted,
          };
        }
      }
    } catch {
      // graph unavailable: fall back to the stop definition
    }
  }

  return {
    kind: "place-cursor",
    prompt: `Place your cursor on the definition of ${stop.name} in the editor.`,
    accepted: [{ nodeId: stop.nodeId, name: stop.name, path: stop.path, span: stop.span }],
  };
}
