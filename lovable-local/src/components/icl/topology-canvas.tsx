import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMemo } from "react";
import { DeviceIcon } from "./device-icon";
import { DEVICE_LABEL, linkKey } from "@/lib/icl/topology";
import type { TopologyDocument, TopologyNode } from "@/lib/icl/types";
import { cn } from "@/lib/utils";

export type NodeMark = "added" | "removed" | "modified";

type DeviceData = { node: TopologyNode; mark?: NodeMark | undefined; selected?: boolean };

const MARK_CLASS: Record<NodeMark, string> = {
  added: "border-success text-success shadow-[0_0_0_3px_color-mix(in_oklab,var(--success)_25%,transparent)]",
  removed: "border-destructive text-destructive opacity-70 border-dashed",
  modified: "border-warning text-warning shadow-[0_0_0_3px_color-mix(in_oklab,var(--warning)_25%,transparent)]",
};

function DeviceNode({ data }: NodeProps<Node<DeviceData>>) {
  const { node, mark, selected } = data;
  return (
    <div
      className={cn(
        "flex w-36 items-center gap-2 rounded-md border bg-card px-2.5 py-2 text-card-foreground transition",
        selected ? "border-primary shadow-glow" : "border-border",
        mark && MARK_CLASS[mark],
      )}
    >
      <Handle type="target" position={Position.Top} className="!size-1.5 !border-0 !bg-primary/60" />
      <div className="grid size-8 shrink-0 place-items-center rounded bg-surface text-primary">
        <DeviceIcon type={node.type} className="size-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate font-mono text-[11px] font-semibold text-foreground">{node.name}</p>
        <p className="truncate text-[10px] text-muted-foreground">
          {DEVICE_LABEL[node.type]} · {node.id}
        </p>
      </div>
      <Handle type="source" position={Position.Bottom} className="!size-1.5 !border-0 !bg-primary/60" />
    </div>
  );
}

const nodeTypes = { device: DeviceNode };

export function TopologyCanvas({
  doc,
  marks,
  linkMarks,
  ghostNodes,
  selectedId,
  onSelect,
  className,
}: {
  doc: TopologyDocument;
  marks?: Record<string, NodeMark> | undefined;
  linkMarks?: Record<string, "added" | "removed"> | undefined;
  ghostNodes?: TopologyNode[] | undefined;
  selectedId?: string | null | undefined;
  onSelect?: ((node: TopologyNode | null) => void) | undefined;
  className?: string | undefined;
}) {
  const { nodes, edges } = useMemo(() => {
    const all = [...doc.nodes, ...(ghostNodes ?? [])];
    const nodes: Node<DeviceData>[] = all.map((n, i) => ({
      id: n.id,
      type: "device",
      position: { x: n.x ?? (i % 4) * 180, y: n.y ?? Math.floor(i / 4) * 140 },
      data: { node: n, mark: marks?.[n.id], selected: selectedId === n.id },
    }));
    const edges: Edge[] = doc.links.map((l, i) => {
      const m = linkMarks?.[linkKey(l)];
      const color = m === "added" ? "var(--success)" : "var(--primary)";
      return {
        id: l.id ?? `e${i}-${l.source}-${l.target}`,
        source: l.source,
        target: l.target,
        label: l.label,
        animated: m === "added",
        style: { stroke: color, strokeWidth: m ? 2 : 1.5, opacity: m ? 1 : 0.6 },
        labelStyle: { fill: "var(--muted-foreground)", fontSize: 10, fontFamily: "var(--font-mono)" },
        labelBgStyle: { fill: "var(--card)" },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
      };
    });
    return { nodes, edges };
  }, [doc, marks, linkMarks, ghostNodes, selectedId]);

  return (
    <div className={cn("h-[460px] w-full rounded-md border bg-surface bg-grid", className)}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_, n) => onSelect?.((n.data as DeviceData).node)}
        onPaneClick={() => onSelect?.(null)}
        colorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
