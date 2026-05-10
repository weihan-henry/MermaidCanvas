## Purpose

I want to design a canvas web app. It can transfer mermaid code into editable elements. Pain point of mermaid: Despite mermaid can quickly design a diagram, but when hendling overlapped elements and unexpected layouts, user is hard to adjust via code. This web app is allow user to input mermaid code to quickly setup a diagram architecture, and then manually adjust the elements(move blocks and arrows). And when user changed the logic of the element(like removing arrows or connecting arrow to annother element), the mermaid code will also change.



User can save the canvas for next edit.



## Frontend Stack

**Framework: React + TypeScript** TypeScript is essentially mandatory here — you'll be modeling complex graph state (nodes, edges, positions) and the type safety will save you constantly.

**Canvas / Diagram Rendering: React Flow** This is the standout choice for your use case. It gives you draggable nodes, connectable edges, and a full graph model out of the box. You'd parse Mermaid into React Flow's node/edge schema, and serialize it back on changes. It handles the hardest parts (hit detection, edge routing, zoom/pan).

**Mermaid Parsing** Mermaid's own JS library (`mermaid`) can render diagrams, but for *parsing* the AST you'd use `@mermaid-js/mermaid-zenuml` or tap into Mermaid's internal parser (it uses a JISON grammar). An alternative is writing a lightweight parser for the subset of Mermaid syntax you want to support (flowcharts first, then sequence diagrams etc).

**Code Editor: Monaco Editor** (the VS Code editor, via `@monaco-editor/react`) Gives you syntax highlighting, live error squiggles, and a professional feel for the code panel.

**State Management: Zustand** Lightweight and perfect for keeping canvas state and code state in sync without the boilerplate of Redux. One store, two views of truth.

**Styling: Tailwind CSS**

#### Interaction Requirements

The canvas must support the following selection and editing behaviors:

1. **Element selection and movement**
   a. Clicking and dragging a block moves it on the canvas. Any arrows connected to the block must follow it (endpoints stay attached so the arrow visually moves with the block).
   b. Hovering over an arrow highlights it and reveals its two endpoints (source and target handles). Clicking an arrow selects it; while an arrow is selected, the toolbar exposes a **Reverse arrow direction** action that swaps source and target. Each endpoint of a selected/hovered arrow is independently draggable: the user can drag an endpoint and drop it onto another element to reconnect, or drop it on empty canvas to leave it pointing to nothing (dangling endpoint allowed).
   c. The user can draw a selection box on empty canvas (drag-to-select) to select multiple elements at once. Selected elements move together as a group, allowing batch repositioning. Shift/Ctrl/Cmd + click extends or toggles the current selection.

2. **Element creation via right-click menu**
   Right-clicking on the canvas opens a context menu containing a **Create** entry. Hovering **Create** reveals a submenu of available block shapes — **Rectangle** (listed first, default), Rounded, Stadium, Diamond, Circle. Selecting a shape inserts a new node at the cursor position with a generated ID as its initial label.

3. **Inline text editing**
   Double-clicking a block enters text-edit mode in place: the label becomes an input the user can type into directly on the canvas. Pressing **Enter** commits the change, **Escape** cancels, and blurring the input also commits. Edits propagate to the store and re-serialize the Mermaid code.

4. **Code panel input must accept all valid characters**
   The Monaco code editor must accept arbitrary keystrokes — including spaces — without rewinding the user's input. The displayed `code` state must update on every keystroke (parsing is debounced separately) so a controlled `<Editor />` re-render never resets in-progress text.

5. **ER diagram source support**
   The code panel must accept Mermaid `erDiagram` syntax in addition to `flowchart`/`graph`. The parser routes on the diagram header: an `erDiagram` first line activates the ER parser, which understands cardinality tokens on each side of the link (`||`, `|o`, `}o`, `}|` and their right-side mirrors `o|`, `o{`, `|{`) and maps them to the corresponding endpoint markers (one, zero-or-one, zero-or-many, one-or-many). Hyphenated entity names (e.g. `DELIVERY-ADDRESS`) are allowed. Canvas edits round-trip back to `erDiagram` source via a dedicated serializer; flowcharts continue to round-trip to `flowchart TD`.

6. **ER-diagram-capable arrows**
   Each edge has independently configurable **start** and **end** endpoint markers so the canvas can express ER (entity-relationship) cardinality in addition to plain flow arrows. When an edge is selected, the toolbar exposes two dropdowns — **Start** and **End** — each offering: *None*, *Arrow*, *Arrow (open)*, *One (||)*, *Many (crow's foot)*, *One or many*, *Zero or one*, *Zero or many*. Markers render as SVG so they orient correctly with edge direction and combine cleanly (e.g. bar + crow for "one or many").

7. **Multi-direction connection points**
   Every shape exposes **20 connection points evenly distributed around its perimeter** so users can connect from any side/angle, not just top/bottom. Connection points are **only visible while the user is actively connecting** (during a connection drag, or when hovering a node to start one) — they stay hidden during normal viewing/editing so they don't clutter the canvas. Connection mode is "loose" — any handle may act as source or target.

8. **Auto-layout on parse**
   When the user inputs (or pastes) a fresh diagram in the code panel, the canvas must immediately render it in a readable arrangement rather than a naive grid. A layered graph layout (Dagre) is run on every parse where none of the parsed nodes were previously positioned by the user. Direction defaults to **LR** for `erDiagram` and **TB** for `flowchart`. Existing user-placed positions are preserved across edits. The toolbar exposes a **Re-layout** button to re-run layout on demand.

9. **Entity attribute tables**
   ER entities defined with an attribute body (`ENTITY { type name PK ... }`) render as a titled table on the canvas: a header row with the entity name and one row per attribute showing **type** (monospace, accent color) and **name** (with an optional PK/FK/UK key tag). Empty entities continue to render as plain rectangles. The double-click-to-rename interaction is restricted to the header row so attribute rows aren't accidentally turned into editors. Attributes round-trip back to the source on save.

10. **Full Mermaid flowchart shape coverage**
    The flowchart parser/renderer/serializer must accept every basic-syntax shape from the Mermaid flowchart spec — Rectangle `[ ]`, Rounded `( )`, Stadium `([ ])`, Subroutine `[[ ]]`, Cylinder `[( )]`, Circle `(( ))`, Double-circle `((( )))`, Asymmetric `> ]`, Diamond `{ }`, Hexagon `{{ }}`, Parallelogram `[/ /]`, Parallelogram-alt `[\\ \\]`, Trapezoid `[/ \\]`, Trapezoid-alt `[\\ /]` — and every shape must be available from the right-click **Create → Shape** submenu. Edge tokens cover solid/thick/dotted/invisible variants and arrow / circle / cross endpoints (`-->`, `==>`, `-.->`, `~~~`, `--o`, `--x`, `<-->`).

11. **Subgraph containers**
    The parser recognizes `subgraph id[Title] ... end` blocks (including nested) and turns each into a container node whose children declare `parentNode: id`. Subgraphs are also creatable from the **Create → Subgraph** entry on the right-click menu. A subgraph renders as a dashed rectangle with a title chip; **double-click the title** to rename, and **drag any other shape** onto the canvas: when the shape's center lands inside a subgraph the store reparents it (smallest containing subgraph wins). Drop a shape outside all subgraphs to detach it. Subgraph borders **auto-expand** to fit child positions; user-driven manual resize via the corner handles also works. Subgraph membership round-trips back into the Mermaid source on save.

12. **Parse-error toasts**
    When the Mermaid source fails to parse, a toast appears at the **bottom-right** of the screen with a short summary. Behavior:
   - Each toast auto-dismisses after **5 seconds**.
   - Clicking a toast expands it to show the full error detail (line number, offending text, message).
   - At most **3 toasts** are visible at once; the oldest is dropped if a newer one arrives.
   - The minimum gap between two toasts is **5 seconds** — errors raised inside that window are suppressed to avoid flooding.

All interactions update the Zustand store, which re-serializes to Mermaid code so the code panel stays in sync.

#### Architecture at a Glance

```
[Monaco Editor] ──parse──▶ [Graph Store (Zustand)] ──render──▶ [React Flow Canvas]
                                    ▲                                    │
                                    └──────────serialize─────────────────┘
```

The store is the single source of truth. Code changes trigger a parse → store update → canvas re-render. Canvas interactions (drag, connect, delete) trigger a store update → serialize → code update.

#### Mermaid Flowchart Syntax Coverage — Outstanding Work

Comparison against the [Mermaid flowchart spec](https://mermaid.ai/open-source/syntax/flowchart.html). Items already implemented are not listed.

##### Logic Syntax (graph structure & semantics)

- [ ] **Edge IDs** (`e1@-->`, `e1@{ animate: true }`) — recognize `id@` prefix on an edge token; carry the id on `Edge.id` so it round-trips and so `linkStyle` / animation directives can target it.
- [ ] **`@{ shape: ... }` node syntax** (Mermaid v11.3+) — accept the new shape-name vocabulary (`bang`, `cloud`, `hourglass`, `bolt`, `brace`, `lean-r`, `cyl`, `doc`, `rounded`, `tri`, `flag`, `hex`, etc.) as alternates for the bracket forms.
- [ ] **Icon shape** (`A@{ shape: icon, icon: name, form: square|circle|rounded, label, pos: t|b, h }`) — render an icon glyph inside the node frame.
- [ ] **Image shape** (`A@{ img: url, label, pos: t|b, w, h, constraint: on|off }`) — render an `<img>` inside the node frame with the constraint flag.
- [ ] **Markdown strings** in labels (backtick-quoted: `["`+`**bold** and *italics*`+`"]`) — parse and render bold/italic/newline; auto-wrap on width.
- [ ] **HTML entity codes** in labels (`&#35;`, `&amp;`, `&lt;`, etc.) — decode in the parser, encode on serialize.
- [ ] **Quote-escaped special characters** in labels (e.g. `["A &quot;quoted&quot; word"]`) — pass through correctly in both directions.
- [ ] **Click handlers** (`click nodeId callback`, `click nodeId call cb()`) — store the binding; the canvas can ignore execution but the syntax must round-trip.
- [ ] **URL links** (`click nodeId "https://…" "tooltip"`, `click nodeId href "url" "_blank"`) — store the URL/tooltip/target; render the node as a clickable link.
- [ ] **Tooltips** — surface the tooltip string on hover; preserve in source.
- [ ] **`direction` inside a subgraph block** — currently we recognize the keyword globally; per-subgraph direction (different from the parent flowchart) is not honored by our auto-layout.
- [ ] **Multidirectional arrow chains** (e.g. `A -->|text| B<--C` on one line) — currently we parse the first edge and drop the suffix. Split into two edges.
- [ ] **Comments mid-line** — only line-leading `%%` is stripped today; tail comments after a node/edge declaration are not.
- [ ] **`accTitle` / `accDescr` accessibility statements** — keep them in source (no canvas effect needed).
- [ ] **Configuration directives** (`---\nconfig:\n  flowchart:\n    defaultRenderer: elk\n---`) — at least preserve them; ideally honor `curve` config for default edge curves.
- [ ] **FontAwesome icons** in labels (`fa:fa-car`, `fab:`, `fas:` …) — map to a glyph (e.g. via Unicode emoji fallback) instead of rendering the literal `fa:fa-car` text.

##### Styling Syntax (cosmetic)

- [ ] **`classDef`** (`classDef big fill:#f9f,stroke:#333,stroke-width:4px;`) — store class definitions; apply on render.
- [ ] **Multi-class definitions** (`classDef a,b ...`) — parse comma list.
- [ ] **`class` statement** (`class A,B big`) — assign one or more classes to existing nodes.
- [ ] **`:::` shorthand** (`A:::big`) — inline class on a node; round-trip.
- [ ] **Default class** (`classDef default ...`) — apply to every node that has no explicit class.
- [ ] **`style` directive** (`style A fill:#f9f,stroke:#333`) — inline per-node CSS-style overrides; render via `node.style`.
- [ ] **`linkStyle`** (`linkStyle 0,1,2 stroke:#ff3,stroke-width:4px,color:blue`) — apply to edges by index; we'll need to preserve declaration order so indices remain stable.
- [ ] **CSS class application** — once classes are stored, expose a small set of recognized CSS keys (`fill`, `stroke`, `stroke-width`, `color`, `stroke-dasharray`) and translate to React Flow `style` and edge stroke attrs.
- [ ] **Edge animation** (`e1@{ animate: true, animation: fast|slow }`) — toggle the React Flow `animated` flag and a CSS dash-march speed.
- [ ] **`stroke-dasharray` (escaped commas)** — parse the `\,` escape inside `classDef`.
- [ ] **Curve style per edge** (`e1@{ curve: stepBefore }`) — choose path generator (bezier vs. step); we currently always use a custom bezier.
- [ ] **Diagram-level curve** (`config: flowchart: curve: ...`) — default for unspecified edges.
- [ ] **Theme directives** (`%%{init: {'theme':'forest'}}%%`) — at minimum preserve in source; ideally swap a small theme palette.
- [ ] **Renderer choice** (`defaultRenderer: elk`) — preserve only; we always render via React Flow.



## Backend

### Canvas Persistence Strategy

#### What Data Needs Saving?

Before picking a format, consider the two layers of state:

1. **Logical state** — nodes, edges, labels, connections (the graph structure)
2. **Visual state** — x/y positions, custom sizes, colors, zoom level, viewport pan

Mermaid code alone can't store visual state (positions, sizes) — that's the whole point of your app. So you need a **custom format** alongside it.

------

#### Recommended Storage Format: JSON document

json

```json
{
  "id": "diagram_abc123",
  "version": 1,
  "meta": {
    "title": "My Architecture",
    "createdAt": "2026-05-09T10:00:00Z",
    "updatedAt": "2026-05-09T12:30:00Z"
  },
  "mermaidSource": "flowchart TD\n  A[Start] --> B[Process]\n  B --> C[End]",
  "canvas": {
    "viewport": { "x": 0, "y": 0, "zoom": 1.2 },
    "nodes": [
      {
        "id": "A",
        "position": { "x": 120, "y": 80 },
        "size": { "width": 160, "height": 50 },
        "style": { "background": "#4A90D9", "color": "#fff" }
      }
    ],
    "edges": [
      {
        "id": "A-B",
        "source": "A",
        "target": "B",
        "waypoints": [{ "x": 200, "y": 160 }]
      }
    ]
  }
}
```

**Why keep `mermaidSource` as a top-level field?** It's the user's "source of truth" for logic. The `canvas` block is purely the visual override layer. When logic changes, you update both; when only positions change, you only update `canvas`.

---

## Backlog

how to remain organized if I paste a changed mermaid code to it?

eg. I created a ER diagram, I adjusted the layout in the app. Latter, due to demand, I need to update some element in the block, I paste the new mermaid code in, how can I remains the layout that I have adjusted? Because if I paste my new code in, all my previous adjusted layout will gone, I will need to do it again, it can take me an hour to re-organize it. 

