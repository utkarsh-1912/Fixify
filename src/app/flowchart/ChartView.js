'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, { Background, Controls, Handle, MarkerType, Position, applyEdgeChanges, applyNodeChanges, useReactFlow } from 'reactflow';
import 'reactflow/dist/style.css';
import { SHAPES } from '@/lib/flowDiagram';

export const DRAG_TYPE = 'application/reactflow';
const LOOK = {
  start: 'rounded-full border-2 border-[var(--foreground)]',
  process: 'rounded-lg border border-[var(--border)]',
  decision: '',
  milestone: 'rounded-lg border border-t-4 border-[var(--border)] border-t-[var(--primary)]',
  end: 'rounded-full border-4 border-double border-[var(--foreground)]',
};

const ChartContext = createContext({ rename: () => {}, active: null });

function Box({ id, type, data, selected, sourcePosition = Position.Right, targetPosition = Position.Left }) {
  const { rename, active } = useContext(ChartContext);
  const [draft, setDraft] = useState(null);
  const save = () => {
    if (draft !== null && draft.trim() && draft !== data.label) rename(id, draft.trim());
    setDraft(null);
  };
  const marked = active === id;
  const border = data.problem ? 'var(--bad)' : marked || selected ? 'var(--primary)' : undefined;
  const glow = marked ? '0 0 0 4px var(--primary-faint)' : 'var(--shadow-card)';
  const text = draft !== null ? (
    <input autoFocus aria-label="Box text" value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={save}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') setDraft(null); }} className="nodrag fx-input w-full !px-2 !py-1 text-center text-xs" />
  ) : <span className="block break-words text-xs font-semibold leading-snug">{data.label}</span>;
  const side = sourcePosition === Position.Bottom ? Position.Right : Position.Bottom;

  return (
    <div onDoubleClick={() => setDraft(data.label)} title="Double-click to change the text">
      {type === 'decision' ? (
        <div className="relative flex h-32 w-32 items-center justify-center">
          <span className="absolute h-[5.6rem] w-[5.6rem] rotate-45 rounded-md border border-[var(--foreground)] bg-[var(--card)]" style={{ borderColor: border, boxShadow: glow }} />
          <span className="relative line-clamp-4 w-20 text-center text-[var(--foreground)]">{text}</span>
        </div>
      ) : (
        <div className={`w-[190px] bg-[var(--card)] px-4 py-2.5 text-center text-[var(--foreground)] ${LOOK[type]}`} style={{ borderColor: border, boxShadow: glow }}>
          {text}
          {data.note && <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]" title={data.note}>{data.note}</span>}
        </div>
      )}
      <Handle type="target" position={targetPosition} />
      <Handle type="source" position={sourcePosition} />
      {type === 'decision' && <Handle type="source" id="side" position={side} />}
    </div>
  );
}
const nodeTypes = Object.fromEntries(SHAPES.map((s) => [s, Box]));

/** The canvas. `dispatch` takes the undoable changes of flowDiagram's historyReducer. */
export default function ChartView({ chart, dispatch, active, onSelect, onAdd, fitKey, children }) {
  const flow = useReactFlow();
  const wrapper = useRef(null);
  const { nodes, edges } = chart;

  // Show everything after a chart is loaded or laid out.
  useEffect(() => {
    const timer = setTimeout(() => flow.fitView({ padding: 0.15, maxZoom: 1.1 }), 80);
    return () => clearTimeout(timer);
  }, [fitKey, flow]);
  useEffect(() => {
    const node = active && flow.getNode(active);
    if (node) flow.setCenter(node.position.x + 95, node.position.y + 30, { zoom: Math.max(flow.getZoom(), 0.8), duration: 250 });
  }, [active, flow]);

  const context = useMemo(() => ({
    active,
    rename: (id, label) => dispatch({ type: 'commit', change: (c) => ({ ...c, nodes: c.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, label } } : n)) }) }),
  }), [active, dispatch]);
  const shownEdges = useMemo(() => edges.map((e) => ({
    ...e,
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--primary)' },
    style: { stroke: 'var(--primary)', strokeWidth: e.selected ? 3 : 1.5 },
    labelStyle: { fill: 'var(--foreground)', fontSize: 12 },
    labelBgStyle: { fill: 'var(--background)' },
  })), [edges]);

  return (
    <ChartContext.Provider value={context}>
      <div ref={wrapper} className="relative min-h-[60vh] flex-1 overflow-hidden rounded-xl border border-[var(--border)] lg:min-h-0"
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
        onDrop={(e) => {
          const type = e.dataTransfer.getData(DRAG_TYPE);
          if (!SHAPES.includes(type)) return;
          e.preventDefault();
          onAdd(type, flow.screenToFlowPosition({ x: e.clientX - 60, y: e.clientY - 20 }));
        }}>
        <ReactFlow
          nodes={nodes} edges={shownEdges} nodeTypes={nodeTypes} minZoom={0.05} deleteKeyCode={null} zoomOnDoubleClick={false}
          onNodesChange={(changes) => dispatch({ type: 'set', change: (c) => ({ ...c, nodes: applyNodeChanges(changes, c.nodes) }) })}
          onEdgesChange={(changes) => dispatch({ type: 'set', change: (c) => ({ ...c, edges: applyEdgeChanges(changes, c.edges) }) })}
          onNodeDragStart={() => dispatch({ type: 'mark' })}
          onConnect={({ source, target, sourceHandle }) => dispatch({ type: 'commit', change: (c) => ({ ...c, edges: [...c.edges, { id: `e-${crypto.randomUUID()}`, source, target, label: '', ...(sourceHandle ? { sourceHandle } : {}) }] }) })}
          onSelectionChange={onSelect}
        >
          <Background color="var(--border)" gap={20} />
          <Controls showInteractive={false} />
        </ReactFlow>
        {children}
      </div>
    </ChartContext.Provider>
  );
}
