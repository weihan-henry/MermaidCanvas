import type { MarkerKind } from "../store/graphStore";

/** SVG <defs> with all marker variants in two orientations:
 *  - end:    arrowhead/foot points along the edge direction (default)
 *  - start:  flipped 180° so the foot points back along the edge direction
 *  Both are rendered as separate <marker> ids so an edge can use any kind on
 *  either end independently.
 */
export function EdgeMarkers() {
  return (
    <svg style={{ position: "absolute", width: 0, height: 0 }} aria-hidden>
      <defs>
        {(["end", "start"] as const).map((side) =>
          (Object.keys(BUILDERS) as MarkerKind[]).map((kind) => {
            const { viewBox, refX, refY, markerWidth, markerHeight, draw } =
              BUILDERS[kind];
            const finalRefX = side === "start" ? markerWidth - refX : refX;
            return (
              <marker
                key={`${kind}-${side}`}
                id={markerId(kind, side)}
                viewBox={viewBox}
                refX={finalRefX}
                refY={refY}
                markerWidth={markerWidth}
                markerHeight={markerHeight}
                orient={side === "start" ? "auto-start-reverse" : "auto"}
                markerUnits="userSpaceOnUse"
              >
                {draw}
              </marker>
            );
          }),
        )}
      </defs>
    </svg>
  );
}

export function markerId(kind: MarkerKind, side: "start" | "end"): string {
  return `mc-marker-${kind}-${side}`;
}

export function markerUrl(kind: MarkerKind, side: "start" | "end"): string | undefined {
  if (kind === "none") return undefined;
  return `url(#${markerId(kind, side)})`;
}

interface MarkerSpec {
  viewBox: string;
  refX: number;
  refY: number;
  markerWidth: number;
  markerHeight: number;
  draw: React.ReactNode;
}

/** All markers are drawn pointing to the right (+x). orient="auto" rotates so
 *  the +x axis aligns with the edge direction at that endpoint.
 */
const STROKE = "#555";

const BUILDERS: Record<MarkerKind, MarkerSpec> = {
  none: {
    viewBox: "0 0 1 1",
    refX: 0,
    refY: 0,
    markerWidth: 1,
    markerHeight: 1,
    draw: null,
  },
  arrow: {
    viewBox: "0 0 12 12",
    refX: 11,
    refY: 6,
    markerWidth: 12,
    markerHeight: 12,
    draw: <path d="M0,1 L11,6 L0,11 Z" fill={STROKE} />,
  },
  "arrow-open": {
    viewBox: "0 0 12 12",
    refX: 11,
    refY: 6,
    markerWidth: 12,
    markerHeight: 12,
    draw: (
      <path
        d="M1,1 L11,6 L1,11"
        fill="none"
        stroke={STROKE}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  // ER markers: drawn so +x is the OUTSIDE (the line side, away from the
  // entity) and refX sits on the entity-facing edge. Crow's-foot toes splay
  // AT the entity, apex points back along the line.
  // ER "one" — single bar perpendicular to the edge, near the entity
  one: {
    viewBox: "0 0 16 16",
    refX: 16,
    refY: 8,
    markerWidth: 16,
    markerHeight: 16,
    draw: <line x1={4} y1={2} x2={4} y2={14} stroke={STROKE} strokeWidth={1.5} />,
  },
  // ER "many" — crow's foot, toes at +x (entity), apex at -x (line side)
  many: {
    viewBox: "0 0 16 16",
    refX: 16,
    refY: 8,
    markerWidth: 16,
    markerHeight: 16,
    draw: (
      <g fill="none" stroke={STROKE} strokeWidth={1.5} strokeLinecap="round">
        <line x1={2} y1={8} x2={14} y2={2} />
        <line x1={2} y1={8} x2={14} y2={8} />
        <line x1={2} y1={8} x2={14} y2={14} />
      </g>
    ),
  },
  // ER "one or many" — bar near entity, then crow's foot opening to entity
  "one-or-many": {
    viewBox: "0 0 22 16",
    refX: 22,
    refY: 8,
    markerWidth: 22,
    markerHeight: 16,
    draw: (
      <g fill="none" stroke={STROKE} strokeWidth={1.5} strokeLinecap="round">
        <line x1={4} y1={2} x2={4} y2={14} />
        <line x1={8} y1={8} x2={20} y2={2} />
        <line x1={8} y1={8} x2={20} y2={8} />
        <line x1={8} y1={8} x2={20} y2={14} />
      </g>
    ),
  },
  // ER "zero or one" — circle on the line side, bar near entity
  "zero-or-one": {
    viewBox: "0 0 22 16",
    refX: 22,
    refY: 8,
    markerWidth: 22,
    markerHeight: 16,
    draw: (
      <g fill="none" stroke={STROKE} strokeWidth={1.5}>
        <circle cx={4} cy={8} r={3} fill="#fff" />
        <line x1={14} y1={2} x2={14} y2={14} />
      </g>
    ),
  },
  // ER "zero or many" — circle on line side, crow's foot opening to entity
  "zero-or-many": {
    viewBox: "0 0 24 16",
    refX: 24,
    refY: 8,
    markerWidth: 24,
    markerHeight: 16,
    draw: (
      <g fill="none" stroke={STROKE} strokeWidth={1.5} strokeLinecap="round">
        <circle cx={4} cy={8} r={3} fill="#fff" />
        <line x1={10} y1={8} x2={22} y2={2} />
        <line x1={10} y1={8} x2={22} y2={8} />
        <line x1={10} y1={8} x2={22} y2={14} />
      </g>
    ),
  },
};
