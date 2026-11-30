import { Check, Copy, FlaskConical } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { CHANGE_STATUS_LABEL, INTEGRITY_LABEL, shortHash } from "@/lib/icl/format";
import type { ChangeStatus, IntegrityState, PublicationStatus, VerificationResult } from "@/lib/icl/types";
import { cn } from "@/lib/utils";

type Variant = NonNullable<BadgeProps["variant"]>;

export function MockTag({ className, label = "Demonstração" }: { className?: string; label?: string }) {
  return (
    <Badge variant="mock" className={className} title="Dado demonstrativo — não existe na Cardano">
      <FlaskConical className="size-3" />
      {label}
    </Badge>
  );
}

const STATUS_VARIANT: Record<ChangeStatus | PublicationStatus, Variant> = {
  local: "success",
  draft: "muted",
  ready: "info",
  awaiting_signature: "warning",
  submitted: "primary",
  confirmed: "success",
};

export function ChangeStatusBadge({ status }: { status: ChangeStatus | PublicationStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{CHANGE_STATUS_LABEL[status]}</Badge>;
}

const INTEGRITY_VARIANT: Record<IntegrityState, Variant> = {
  valid: "success",
  divergent: "destructive",
  unverified: "muted",
};

export function IntegrityBadge({ state }: { state: IntegrityState }) {
  return (
    <Badge variant={INTEGRITY_VARIANT[state]}>
      <span className={cn("size-1.5 rounded-full bg-current", state !== "unverified" && "pulse-dot")} />
      {INTEGRITY_LABEL[state]}
    </Badge>
  );
}

const RESULT_VARIANT: Record<VerificationResult, Variant> = {
  MATCH: "success",
  MISMATCH: "destructive",
  NOT_FOUND: "warning",
  PENDING: "info",
  ERROR: "destructive",
};

export function ResultBadge({ result }: { result: VerificationResult }) {
  return <Badge variant={RESULT_VARIANT[result]}>{result.replace("_", " ")}</Badge>;
}

export function HashText({
  hash,
  short = false,
  className,
}: {
  hash: string | null | undefined;
  short?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  if (!hash) return <span className="text-hash text-muted-foreground">—</span>;
  return (
    <span className={cn("group inline-flex items-start gap-1.5", className)}>
      <code className="text-hash text-foreground/90" title={hash}>
        {short ? shortHash(hash) : hash}
      </code>
      <button
        type="button"
        aria-label="Copiar hash"
        className="mt-0.5 shrink-0 text-muted-foreground opacity-60 transition hover:text-primary group-hover:opacity-100"
        onClick={() => {
          void navigator.clipboard?.writeText(hash);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string | undefined;
  title: string;
  description?: string | undefined;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1.5">
        {eyebrow && (
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        )}
        <h1 className="text-2xl font-semibold md:text-3xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1", className)}>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export function Panel({
  title,
  icon,
  actions,
  children,
  className,
}: {
  title?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("panel overflow-hidden", className)}>
      {title && (
        <header className="flex items-center justify-between gap-2 border-b bg-surface px-4 py-3">
          <h2 className="flex items-center gap-2 font-sans text-sm font-semibold">
            {icon && <span className="text-primary [&_svg]:size-4">{icon}</span>}
            {title}
          </h2>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
