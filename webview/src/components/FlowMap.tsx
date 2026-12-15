import type { Tour } from "../../../src/shared/schema";

export const RELATION_LABEL: Record<string, string> = {
  calls: "calls",
  called_by: "is called by",
  references: "references",
  referenced_by: "is referenced by",
  conceptual: "conceptual jump",
};

export function FlowMap({
  tour,
  currentStop,
  visited,
  onSelectStop,
}: {
  tour: Tour;
  currentStop: number;
  visited: number[];
  onSelectStop: (stopIndex: number) => void;
}) {
  const total = tour.stops.length;
  const index = Math.min(Math.max(0, currentStop), total - 1);
  return (
    <nav className="flow-map-nav" aria-label="Flow map">
      <ol className="flow-map">
        {tour.stops.map((item, i) => {
          const status = i === index ? "current" : visited.includes(i) ? "visited" : "upcoming";
          const relation = i > 0 ? item.relationFromPrevious : null;
          const relationLabel = relation ? (RELATION_LABEL[relation] ?? relation) : "";
          const isJump = relation === "conceptual";
          return (
            <li key={`${item.nodeId}-${i}`} className={`flow-stop ${status}`}>
              {i > 0 ? (
                <span className={`flow-edge ${isJump ? "conceptual" : "graph"}`}>
                  <span className="flow-edge-label">{relationLabel}</span>
                  <span className="flow-edge-track" aria-hidden="true" />
                  {isJump && item.jumpNote ? <span className="sr-only">: {item.jumpNote}</span> : null}
                </span>
              ) : null}
              <button
                type="button"
                className={`flow-node ${status}`}
                aria-label={`Stop ${i + 1}: ${item.title}`}
                aria-current={i === index ? "step" : undefined}
                title={isJump && item.jumpNote ? item.jumpNote : undefined}
                onClick={() => onSelectStop(i)}
              >
                <span className="flow-node-index" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="flow-node-title">{item.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
