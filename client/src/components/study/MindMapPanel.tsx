import { useState, useCallback, useEffect } from 'react';
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  BackgroundVariant,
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

interface LayoutNode {
  id: string;
  label: string;
  x: number;
  y: number;
  depth: number;
}

function flattenTree(node: MindMapNode, depth = 0, x = 0, y = 0, childIndex = 0, totalSiblings = 1): LayoutNode[] {
  const VERTICAL_GAP = 80;
  const HORIZONTAL_GAP = 220;
  
  const offsetY = y + childIndex * VERTICAL_GAP - ((totalSiblings - 1) * VERTICAL_GAP) / 2;
  const current: LayoutNode = { id: node.id, label: node.label, x, y: offsetY, depth };
  
  const children = node.children || [];
  const childNodes = children.flatMap((child, i) =>
    flattenTree(child, depth + 1, x + HORIZONTAL_GAP, offsetY, i, children.length)
  );
  
  return [current, ...childNodes];
}

function buildFlow(root: MindMapNode): { nodes: Node[]; edges: Edge[] } {
  const flat = flattenTree(root, 0, 80, 300);

  const colorsByDepth = [
    { bg: '#4040cb', border: '#6272f2', text: '#ffffff' },
    { bg: '#1e3a5f', border: '#3b82f6', text: '#bfdbfe' },
    { bg: '#1a2f1a', border: '#16a34a', text: '#bbf7d0' },
    { bg: '#3b1f0f', border: '#ea580c', text: '#fed7aa' },
  ];

  const nodes: Node[] = flat.map((n) => {
    const c = colorsByDepth[Math.min(n.depth, 3)];
    return {
      id: n.id,
      position: { x: n.x, y: n.y },
      data: { label: n.label },
      style: {
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.text,
        borderRadius: n.depth === 0 ? '12px' : '8px',
        padding: n.depth === 0 ? '10px 20px' : '6px 14px',
        fontSize: n.depth === 0 ? '14px' : '12px',
        fontWeight: n.depth === 0 ? '700' : '500',
        fontFamily: 'Inter, sans-serif',
        minWidth: n.depth === 0 ? '140px' : '100px',
        textAlign: 'center' as const,
        boxShadow: n.depth === 0 ? '0 0 20px rgba(98,114,242,0.3)' : 'none',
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
        style: { stroke: '#334155', strokeWidth: 1.5 },
        animated: false,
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

  // Auto-load cached mind map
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

        {generated && !loading && (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            attributionPosition="bottom-left"
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1e293b" />
            <Controls style={{ background: '#1e293b', border: '1px solid #334155' }} />
            <MiniMap
              style={{ background: '#0f172a', border: '1px solid #1e293b' }}
              nodeColor="#4040cb"
              maskColor="rgba(0,0,0,0.3)"
            />
          </ReactFlow>
        )}
      </div>

      {/* Fullscreen overlay */}
      {fullscreen && generated && !loading && (
        <div className="fixed inset-0 z-50 bg-surface-950 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800 bg-surface-950/90 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-medium text-white">Mind Map — Fullscreen</span>
            </div>
            <button
              onClick={() => setFullscreen(false)}
              className="btn-ghost py-1.5 px-3"
            >
              <Minimize2 className="w-4 h-4" />
              Exit
            </button>
          </div>
          <div className="flex-1">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              fitView
              fitViewOptions={{ padding: 0.1 }}
              attributionPosition="bottom-left"
            >
              <Background variant={BackgroundVariant.Dots} gap={30} size={1.5} color="#1e293b" />
              <Controls style={{ background: '#1e293b', border: '1px solid #334155' }} />
              <MiniMap
                style={{ background: '#0f172a', border: '1px solid #1e293b' }}
                nodeColor="#4040cb"
                maskColor="rgba(0,0,0,0.3)"
              />
            </ReactFlow>
          </div>
        </div>
      )}
    </div>
  );
}
