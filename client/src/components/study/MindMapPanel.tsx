import { useState, useCallback, useEffect, useMemo } from 'react';
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  BackgroundVariant,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { Network, Loader2, RefreshCw, Maximize2, Minimize2 } from 'lucide-react';
import { aiApi } from '../../services/api';
import { useToast } from '../Toast';
import { MindMapNode, PDF } from '../../types';

interface MindMapPanelProps {
  pdfId: string;
  pdf: PDF;
  onCacheUpdate: (key: string, value: string) => void;
}

interface TreeNode {
  id: string;
  label: string;
  children: TreeNode[];
  width: number;
}

const COLORS = [
  { bg: '#6366f1', border: '#818cf8', text: '#ffffff' },
  { bg: '#2563eb', border: '#60a5fa', text: '#dbeafe' },
  { bg: '#059669', border: '#34d399', text: '#d1fae5' },
  { bg: '#d97706', border: '#fbbf24', text: '#fffbeb' },
];

const VERTICAL_GAP = 20;
const HORIZONTAL_GAP = 180;
const NODE_HEIGHT = 36;

function calcWidth(label: string): number {
  return Math.max(100, label.length * 9 + 24);
}

function buildTree(node: MindMapNode): TreeNode {
  const children = (node.children || []).map(buildTree);
  return {
    id: node.id,
    label: node.label,
    children,
    width: calcWidth(node.label),
  };
}

interface LayoutPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  depth: number;
  width: number;
}

function layoutTree(node: TreeNode, depth = 0): { points: LayoutPoint[]; height: number } {
  if (node.children.length === 0) {
    return {
      points: [{ id: node.id, label: node.label, x: depth * HORIZONTAL_GAP, y: 0, depth, width: node.width }],
      height: NODE_HEIGHT,
    };
  }

  const childLayouts = node.children.map((child) => layoutTree(child, depth + 1));
  const totalHeight = childLayouts.reduce((sum, l) => sum + l.height, 0) + (node.children.length - 1) * VERTICAL_GAP;
  let currentY = -totalHeight / 2;

  const points: LayoutPoint[] = [
    { id: node.id, label: node.label, x: depth * HORIZONTAL_GAP, y: 0, depth, width: node.width },
  ];

  for (const layout of childLayouts) {
    for (const p of layout.points) {
      points.push({ ...p, y: p.y + currentY + layout.height / 2 });
    }
    currentY += layout.height + VERTICAL_GAP;
  }

  return { points, height: totalHeight };
}

function buildFlow(root: MindMapNode): { nodes: Node[]; edges: Edge[] } {
  const tree = buildTree(root);
  const { points } = layoutTree(tree);

  const nodes: Node[] = points.map((p) => {
    const c = COLORS[Math.min(p.depth, 3)];
    return {
      id: p.id,
      position: { x: p.x, y: p.y },
      data: { label: p.label },
      style: {
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.text,
        borderRadius: p.depth === 0 ? '10px' : '8px',
        padding: p.depth === 0 ? '8px 20px' : '6px 14px',
        fontSize: p.depth === 0 ? '13px' : '12px',
        fontWeight: p.depth === 0 ? '700' : '500',
        fontFamily: 'Inter, sans-serif',
        minWidth: `${p.width}px`,
        textAlign: 'center' as const,
        boxShadow: p.depth === 0 ? '0 0 16px rgba(99,102,241,0.35)' : '0 2px 6px rgba(0,0,0,0.3)',
      },
    };
  });

  const edges: Edge[] = [];
  function addEdges(node: MindMapNode) {
    (node.children || []).forEach((child) => {
      edges.push({
        id: `${node.id}-${child.id}`,
        source: node.id,
        target: child.id,
        type: 'smoothstep',
        style: { stroke: '#475569', strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#475569', width: 14, height: 14 },
      });
      addEdges(child);
    });
  }
  addEdges(root);

  return { nodes, edges };
}

export function MindMapPanel({ pdfId, pdf, onCacheUpdate }: MindMapPanelProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (pdf.cachedMindMap) {
      try {
        const mindMap = JSON.parse(pdf.cachedMindMap) as MindMapNode;
        const { nodes: n, edges: e } = buildFlow(mindMap);
        setNodes(n);
        setEdges(e);
        setGenerated(true);
      } catch {
        // Invalid cache, ignore
      }
    }
  }, [pdf.cachedMindMap]);

  const generate = useCallback(async () => {
    setLoading(true);
    try {
      const res = await aiApi.generateMindMap(pdfId);
      const raw = JSON.stringify(res.data.data.mindMap);
      onCacheUpdate('cachedMindMap', raw);
      const { nodes: n, edges: e } = buildFlow(res.data.data.mindMap);
      setNodes(n);
      setEdges(e);
      setGenerated(true);
    } catch (err: any) {
      toast(err.response?.data?.message || 'Mind map generation failed', 'error');
    } finally {
      setLoading(false);
    }
  }, [pdfId, setNodes, setEdges, toast, onCacheUpdate]);

  const renderFlow = (inline = false) => (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      fitView
      fitViewOptions={{ padding: inline ? 0.2 : 0.1 }}
      attributionPosition="bottom-left"
      minZoom={0.3}
      maxZoom={2}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1e293b" />
      <Controls style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }} />
      <MiniMap
        style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: '8px' }}
        nodeColor="#6366f1"
        maskColor="rgba(0,0,0,0.4)"
      />
    </ReactFlow>
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-emerald-400" />
          <span className="text-sm font-medium text-white">Mind Map</span>
        </div>
        {generated && (
          <div className="flex items-center gap-1">
            <button
              onClick={() => setFullscreen(true)}
              className="btn-ghost py-1 px-2"
              title="Open fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button onClick={generate} disabled={loading} className="btn-ghost py-1 px-2 text-xs">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Regenerate
            </button>
          </div>
        )}
      </div>

      <div className="flex-1">
        {!generated && !loading && (
          <div className="flex flex-col items-center justify-center h-full py-10 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-900/30 border border-emerald-800/50 flex items-center justify-center mb-4">
              <Network className="w-7 h-7 text-emerald-400" />
            </div>
            <p className="text-white font-medium text-sm mb-1">Visualize key concepts</p>
            <p className="text-surface-400 text-xs mb-6">Generate an interactive mind map from this PDF</p>
            <button onClick={generate} disabled={loading} className="btn-primary">
              <Network className="w-4 h-4" />
              Generate Mind Map
            </button>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            <p className="text-surface-400 text-sm">Building mind map...</p>
          </div>
        )}

        {generated && !loading && renderFlow(true)}
      </div>

      {fullscreen && generated && !loading && (
        <div className="fixed inset-0 z-50 bg-surface-950 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800 bg-surface-950/90 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-medium text-white">Mind Map — Fullscreen</span>
            </div>
            <button onClick={() => setFullscreen(false)} className="btn-ghost py-1.5 px-3">
              <Minimize2 className="w-4 h-4" />
              Exit
            </button>
          </div>
          <div className="flex-1">{renderFlow(false)}</div>
        </div>
      )}
    </div>
  );
}
