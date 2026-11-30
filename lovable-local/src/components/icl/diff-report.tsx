import { Minus, Pencil, Plus } from "lucide-react";
import type { TopologyDiff } from "@/lib/icl/topology";
import { DEVICE_LABEL } from "@/lib/icl/topology";
import { cn } from "@/lib/utils";

function Group({
  title,
  tone,
  icon,
  items,
}: {
  title: string;
  tone: "success" | "destructive" | "warning";
  icon: React.ReactNode;
  items: string[];
}) {
  const color = { success: "text-success", destructive: "text-destructive", warning: "text-warning" }[tone];
  return (
    <div className="rounded-md border bg-surface p-3">
      <p className={cn("flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider", color)}>
        {icon} {title} <span className="ml-auto font-mono">{items.length}</span>
      </p>
      {items.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {items.map((t) => (
            <li key={t} className="break-words font-mono text-xs text-foreground/90">{t}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Nenhum</p>
      )}
    </div>
  );
}

export function DiffReport({ diff }: { diff: TopologyDiff }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Group title="Equip. adicionados" tone="success" icon={<Plus className="size-3.5" />} items={diff.addedNodes.map((n) => `${n.id} · ${n.name} (${DEVICE_LABEL[n.type]})`)} />
      <Group title="Equip. removidos" tone="destructive" icon={<Minus className="size-3.5" />} items={diff.removedNodes.map((n) => `${n.id} · ${n.name}`)} />
      <Group title="Equip. modificados" tone="warning" icon={<Pencil className="size-3.5" />} items={diff.modifiedNodes.map((m) => `${m.after.id} · ${m.after.name}`)} />
      <Group title="Equip. renomeados" tone="warning" icon={<Pencil className="size-3.5" />} items={diff.renamedNodes.map((m) => `${m.after.id} · ${m.before.name} → ${m.after.name}`)} />
      <Group title="Equip. retipados" tone="warning" icon={<Pencil className="size-3.5" />} items={diff.retypedNodes.map((m) => `${m.after.id} · ${DEVICE_LABEL[m.before.type]} (${m.before.shape ?? "—"}) → ${DEVICE_LABEL[m.after.type]} (${m.after.shape ?? "—"})`)} />
      <Group title="Reposicionamentos" tone="warning" icon={<Pencil className="size-3.5" />} items={diff.repositionedNodes.map((m) => `${m.after.id} · (${m.before.x ?? "—"}, ${m.before.y ?? "—"}) → (${m.after.x ?? "—"}, ${m.after.y ?? "—"})`)} />
      <Group title="Conexões adicionadas" tone="success" icon={<Plus className="size-3.5" />} items={diff.addedLinks.map((l) => `${l.id ?? ""} · ${l.source} ↔ ${l.target}${l.label ? ` · ${l.label}` : ""}`)} />
      <Group title="Conexões removidas" tone="destructive" icon={<Minus className="size-3.5" />} items={diff.removedLinks.map((l) => `${l.id ?? ""} · ${l.source} ↔ ${l.target}${l.label ? ` · ${l.label}` : ""}`)} />
      <Group title="Conexões alteradas" tone="warning" icon={<Pencil className="size-3.5" />} items={diff.changedLinks.map(({ before, after }) => `${after.id ?? ""} · ${before.source} → ${before.target} (${before.label ?? "—"}) ⇒ ${after.source} → ${after.target} (${after.label ?? "—"})${before.style !== after.style ? " · estilo alterado" : ""}${JSON.stringify(before.points) !== JSON.stringify(after.points) ? " · trajeto alterado" : ""}`)} />
    </div>
  );
}
