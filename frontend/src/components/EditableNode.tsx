import { useEffect, useRef, useState } from "react";
import { Handle, type NodeProps } from "reactflow";
import { useGraphStore } from "../store/graphStore";
import { HANDLES_BY_SHAPE, type ShapeKind } from "../nodeHandles";

const BORDER = "#4A90D9";
const BORDER_SELECTED = "#aa3bff";
const BG = "#fff";

interface ErAttribute {
  type: string;
  name: string;
  key?: string;
  comment?: string;
}

/** Map common FontAwesome class names to a Unicode glyph fallback. We don't
 *  ship the FontAwesome font; this is purely so labels containing `fa:fa-car`
 *  show *something* recognizable rather than literal text. */
const FA_GLYPH: Record<string, string> = {
  "fa-car": "🚗",
  "fa-truck": "🚚",
  "fa-plane": "✈️",
  "fa-train": "🚆",
  "fa-ship": "🚢",
  "fa-bus": "🚌",
  "fa-home": "🏠",
  "fa-user": "👤",
  "fa-users": "👥",
  "fa-check": "✓",
  "fa-times": "✕",
  "fa-star": "★",
  "fa-heart": "♥",
  "fa-cog": "⚙",
  "fa-search": "🔍",
  "fa-envelope": "✉",
  "fa-phone": "📞",
  "fa-camera": "📷",
  "fa-folder": "📁",
  "fa-file": "📄",
  "fa-database": "🗄",
  "fa-server": "🖥",
  "fa-cloud": "☁",
  "fa-lock": "🔒",
  "fa-unlock": "🔓",
  "fa-key": "🔑",
  "fa-bell": "🔔",
  "fa-calendar": "📅",
  "fa-clock": "🕒",
  "fa-warning": "⚠",
  "fa-exclamation": "❗",
  "fa-question": "❓",
  "fa-info": "ℹ",
};

/** Render a label that may contain FontAwesome tokens (`fa:fa-car`) and/or
 *  inline Markdown (when `markdown` is true: **bold**, *italic*, line breaks).
 *  When `icon` or `img` are supplied from @{ shape: icon/image, ... } the
 *  glyph/image is rendered alongside the label.
 */
function LabelText({
  text,
  markdown,
  icon,
  img,
}: {
  text: string;
  markdown?: boolean;
  icon?: string;
  img?: string;
}) {
  // First pass: replace `fa:fa-name` and `fak:...` tokens with glyphs.
  const withGlyphs = text.replace(
    /\bfa[bsrldk]?:([\w-]+)/g,
    (_m, name) => FA_GLYPH[name] ?? `[${name}]`,
  );

  let body: React.ReactNode = withGlyphs;
  if (markdown) {
    // Very small Markdown: **bold**, *italic*, and newlines.
    const parts: React.ReactNode[] = [];
    const lines = withGlyphs.split(/\r?\n/);
    lines.forEach((ln, li) => {
      // Walk the line, alternating between literal text and **/* spans.
      let remaining = ln;
      let key = 0;
      while (remaining.length > 0) {
        const bold = remaining.match(/\*\*([^*]+)\*\*/);
        const italic = remaining.match(/(?<!\*)\*([^*]+)\*(?!\*)/);
        let next: { start: number; end: number; node: React.ReactNode } | null = null;
        if (bold && bold.index !== undefined) {
          next = {
            start: bold.index,
            end: bold.index + bold[0].length,
            node: <strong key={`b${li}-${key++}`}>{bold[1]}</strong>,
          };
        }
        if (italic && italic.index !== undefined) {
          if (!next || italic.index < next.start) {
            next = {
              start: italic.index,
              end: italic.index + italic[0].length,
              node: <em key={`i${li}-${key++}`}>{italic[1]}</em>,
            };
          }
        }
        if (!next) {
          parts.push(remaining);
          break;
        }
        if (next.start > 0) parts.push(remaining.slice(0, next.start));
        parts.push(next.node);
        remaining = remaining.slice(next.end);
      }
      if (li < lines.length - 1) parts.push(<br key={`br${li}`} />);
    });
    body = parts;
  }

  return (
    <span
      className="text-sm select-none"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, textAlign: "center" }}
    >
      {img && (
        <img
          src={img}
          alt=""
          style={{ width: 24, height: 24, objectFit: "contain" }}
        />
      )}
      {icon && <span style={{ fontSize: 16 }}>{FA_GLYPH[icon] ?? `[${icon}]`}</span>}
      <span>{body}</span>
    </span>
  );
}

interface ShapeFrameProps {
  shape: ShapeKind;
  selected: boolean;
  width: number;
  height: number;
  children: React.ReactNode;
}

function AttrCell({
  value,
  onCommit,
  monospace,
  color,
  placeholder,
}: {
  value: string;
  onCommit: (next: string) => void;
  monospace?: boolean;
  color?: string;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    if (draft !== value) onCommit(draft);
  };
  const cancel = () => {
    setDraft(value);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") cancel();
        }}
        onMouseDown={(e) => e.stopPropagation()}
        placeholder={placeholder}
        className="bg-transparent outline-none border-b border-purple-400"
        style={{
          fontSize: 12,
          color,
          fontFamily: monospace ? "ui-monospace, Consolas, monospace" : undefined,
          width: Math.max(50, draft.length * 7 + 12),
        }}
      />
    );
  }
  return (
    <span
      onDoubleClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      style={{ cursor: "text" }}
    >
      {value
        ? value
        : placeholder
          ? <span style={{ color: "#bbb" }}>{placeholder}</span>
          : <span>&nbsp;</span>}
    </span>
  );
}

function EntityFrame({
  nodeId,
  selected,
  label,
  attributes,
  onLabelDoubleClick,
  onUpdateAttr,
}: {
  nodeId: string;
  selected: boolean;
  label: React.ReactNode;
  attributes: ErAttribute[];
  onLabelDoubleClick?: (e: React.MouseEvent) => void;
  onUpdateAttr: (
    index: number,
    field: "type" | "name" | "key",
    value: string,
  ) => void;
}) {
  void nodeId;
  const stroke = selected ? BORDER_SELECTED : BORDER;
  const strokeWidth = selected ? 2 : 1;
  return (
    <div
      style={{
        background: BG,
        border: `${strokeWidth}px solid ${stroke}`,
        borderRadius: 4,
        minWidth: 180,
        // Shrink-to-fit: let the wrapper hug the auto-sized table so each
        // column ends up exactly as wide as its widest cell.
        display: "inline-block",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      <div
        onDoubleClick={onLabelDoubleClick}
        style={{
          padding: "6px 10px",
          background: "#eef3fb",
          borderBottom: `1px solid ${stroke}`,
          textAlign: "center",
          fontWeight: 600,
          fontSize: 13,
          color: "#1f3b66",
        }}
      >
        {label}
      </div>
      <table
        style={{
          borderCollapse: "collapse",
          // Auto layout: each column expands to fit its widest cell;
          // the table itself grows to fit all columns rather than being
          // clamped to the wrapper's fixed width.
          tableLayout: "auto",
          width: "auto",
        }}
      >
        <tbody>
          {attributes.map((a, i) => {
            const cellBase: React.CSSProperties = {
              padding: "3px 10px",
              fontSize: 12,
              whiteSpace: "nowrap",
              borderTop: i === 0 ? "none" : "1px solid #d6dde7",
              borderRight: "1px solid #d6dde7",
              boxSizing: "border-box",
            };
            return (
              <tr key={i}>
                <td
                  style={{
                    ...cellBase,
                    color: "#7a3fa0",
                    fontFamily: "ui-monospace, Consolas, monospace",
                  }}
                >
                  <AttrCell
                    value={a.type}
                    onCommit={(v) => onUpdateAttr(i, "type", v)}
                    monospace
                    color="#7a3fa0"
                    placeholder="type"
                  />
                </td>
                <td
                  style={{
                    ...cellBase,
                    color: "#222",
                  }}
                >
                  <AttrCell
                    value={a.name}
                    onCommit={(v) => onUpdateAttr(i, "name", v)}
                    color="#222"
                    placeholder="name"
                  />
                </td>
                <td
                  style={{
                    ...cellBase,
                    color: "#888",
                    borderRight: "none",
                  }}
                >
                  <AttrCell
                    value={a.key ?? ""}
                    onCommit={(v) => onUpdateAttr(i, "key", v)}
                    color="#888"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const SVG_SHAPES = new Set<string>([
  "circle",
  "diamond",
  "double-circle",
  "asymmetric",
  "hexagon",
  "parallelogram",
  "parallelogram-alt",
  "trapezoid",
  "trapezoid-alt",
  "cylinder",
]);

function shapePath(
  shape: ShapeKind,
  w: number,
  h: number,
): React.ReactNode {
  const sw = 1;
  switch (shape) {
    case "circle":
      return (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={w / 2 - sw}
          ry={h / 2 - sw}
          fill={BG}
        />
      );
    case "double-circle":
      return (
        <>
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - sw} ry={h / 2 - sw} fill={BG} />
          <ellipse
            cx={w / 2}
            cy={h / 2}
            rx={w / 2 - sw - 4}
            ry={h / 2 - sw - 4}
            fill="none"
          />
        </>
      );
    case "diamond":
      return (
        <polygon
          points={`${w / 2},${sw} ${w - sw},${h / 2} ${w / 2},${h - sw} ${sw},${h / 2}`}
          fill={BG}
        />
      );
    case "asymmetric":
      // Flag / pennant shape — angled left edge.
      return (
        <polygon
          points={`${sw},${sw} ${w - sw},${sw} ${w - sw},${h - sw} ${sw},${h - sw} ${12},${h / 2}`}
          fill={BG}
        />
      );
    case "hexagon":
      return (
        <polygon
          points={`${10},${sw} ${w - 10},${sw} ${w - sw},${h / 2} ${w - 10},${h - sw} ${10},${h - sw} ${sw},${h / 2}`}
          fill={BG}
        />
      );
    case "parallelogram":
      return (
        <polygon
          points={`${14},${sw} ${w - sw},${sw} ${w - 14},${h - sw} ${sw},${h - sw}`}
          fill={BG}
        />
      );
    case "parallelogram-alt":
      return (
        <polygon
          points={`${sw},${sw} ${w - 14},${sw} ${w - sw},${h - sw} ${14},${h - sw}`}
          fill={BG}
        />
      );
    case "trapezoid":
      return (
        <polygon
          points={`${14},${sw} ${w - 14},${sw} ${w - sw},${h - sw} ${sw},${h - sw}`}
          fill={BG}
        />
      );
    case "trapezoid-alt":
      return (
        <polygon
          points={`${sw},${sw} ${w - sw},${sw} ${w - 14},${h - sw} ${14},${h - sw}`}
          fill={BG}
        />
      );
    case "cylinder":
      // Two ellipse caps top and bottom + side rectangle.
      return (
        <>
          <path
            d={`M ${sw},${10}
                A ${(w - 2 * sw) / 2},${8} 0 0 1 ${w - sw},${10}
                L ${w - sw},${h - 10}
                A ${(w - 2 * sw) / 2},${8} 0 0 1 ${sw},${h - 10}
                Z`}
            fill={BG}
          />
          <ellipse
            cx={w / 2}
            cy={10}
            rx={(w - 2 * sw) / 2}
            ry={8}
            fill="none"
          />
        </>
      );
    default:
      return null;
  }
}

function ShapeFrame({ shape, selected, width, height, children }: ShapeFrameProps) {
  const stroke = selected ? BORDER_SELECTED : BORDER;
  const strokeWidth = selected ? 2 : 1;

  if (SVG_SHAPES.has(shape)) {
    return (
      <div
        style={{
          position: "relative",
          width,
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width={width}
          height={height}
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            stroke,
            strokeWidth,
            fill: BG,
          }}
        >
          {shapePath(shape, width, height)}
        </svg>
        <div style={{ position: "relative", zIndex: 1, padding: "0 12px", textAlign: "center" }}>
          {children}
        </div>
      </div>
    );
  }

  // Box-style shapes via CSS.
  if (shape === "subroutine") {
    return (
      <div
        style={{
          background: BG,
          border: `${strokeWidth}px solid ${stroke}`,
          borderRadius: 4,
          padding: "10px 18px",
          minWidth: 90,
          minHeight: 36,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxSizing: "border-box",
          boxShadow: `inset 6px 0 0 0 ${BG}, inset 6px 0 0 ${strokeWidth}px ${stroke}, inset -6px 0 0 0 ${BG}, inset -6px 0 0 ${strokeWidth}px ${stroke}`,
        }}
      >
        {children}
      </div>
    );
  }

  const radius = shape === "stadium" ? 999 : shape === "round" ? 16 : 4;
  return (
    <div
      style={{
        background: BG,
        border: `${strokeWidth}px solid ${stroke}`,
        borderRadius: radius,
        padding: "10px 16px",
        minWidth: 90,
        minHeight: 36,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
      }}
    >
      {children}
    </div>
  );
}

export function EditableNode({ id, data, selected }: NodeProps) {
  const updateNodeLabel = useGraphStore((s) => s.updateNodeLabel);
  const updateAttribute = useGraphStore((s) => s.updateAttribute);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(data?.label ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  const shape = ((data?.shape as ShapeKind) || "rect") as ShapeKind;

  useEffect(() => {
    setDraft(data?.label ?? "");
  }, [data?.label]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim() || id;
    if (next !== data?.label) updateNodeLabel(id, next);
  };

  const cancel = () => {
    setDraft(data?.label ?? "");
    setEditing(false);
  };

  const label = editing ? (
    <input
      ref={inputRef}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") cancel();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="text-sm text-center bg-transparent outline-none border-b border-purple-400"
      style={{ width: Math.max(60, draft.length * 8) }}
    />
  ) : (
    <LabelText
      text={data?.label ?? id}
      markdown={!!data?.markdown}
      icon={(data?.extras as Record<string, string> | undefined)?.icon}
      img={(data?.extras as Record<string, string> | undefined)?.img}
    />
  );

  const dims = ((): { width: number; height: number } => {
    switch (shape) {
      case "circle":
        return { width: 90, height: 90 };
      case "double-circle":
        return { width: 100, height: 100 };
      case "diamond":
        return { width: 130, height: 80 };
      case "hexagon":
        return { width: 140, height: 70 };
      case "asymmetric":
        return { width: 140, height: 60 };
      case "parallelogram":
      case "parallelogram-alt":
      case "trapezoid":
      case "trapezoid-alt":
        return { width: 150, height: 60 };
      case "cylinder":
        return { width: 120, height: 80 };
      default:
        return { width: 0, height: 0 };
    }
  })();

  const attributes = (data?.attributes as ErAttribute[] | undefined) ?? [];

  const click = data?.click as
    | { kind: "url" | "callback"; target: string; linkTarget?: string }
    | undefined;
  const tooltip = data?.tooltip as string | undefined;

  return (
    <div
      className="mc-node"
      title={tooltip}
      onDoubleClick={(e) => {
        if (shape === "entity") return;
        e.stopPropagation();
        setEditing(true);
      }}
      onClick={(e) => {
        // Only treat as link if the user clicked on the label area (not on
        // a handle) and this node has a URL click binding.
        if (click?.kind === "url") {
          e.stopPropagation();
          window.open(click.target, click.linkTarget || "_blank");
        }
      }}
      style={{
        position: "relative",
        cursor: click?.kind === "url" ? "pointer" : undefined,
      }}
    >
      {shape === "entity" ? (
        <EntityFrame
          nodeId={id}
          selected={!!selected}
          label={label}
          attributes={attributes}
          onLabelDoubleClick={(e) => {
            e.stopPropagation();
            setEditing(true);
          }}
          onUpdateAttr={(idx, field, value) =>
            updateAttribute(id, idx, field, value)
          }
        />
      ) : (
        <ShapeFrame
          shape={shape}
          selected={!!selected}
          width={dims.width}
          height={dims.height}
        >
          {label}
        </ShapeFrame>
      )}
      {HANDLES_BY_SHAPE[shape].map((h) => (
        <Handle
          key={h.id}
          id={h.id}
          type="source"
          position={h.position}
          className="mc-handle"
          style={{
            left: `${h.fx * 100}%`,
            top: `${h.fy * 100}%`,
            transform: "translate(-50%, -50%)",
            width: 8,
            height: 8,
            background: "#aa3bff",
            border: "1.5px solid #fff",
            borderRadius: "50%",
          }}
        />
      ))}
    </div>
  );
}
