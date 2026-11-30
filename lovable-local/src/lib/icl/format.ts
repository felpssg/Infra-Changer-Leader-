import type { ChangeStatus, ChangeType, IntegrityState, PublicationStatus } from "./types";

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

export const shortHash = (h: string | null | undefined, n = 8) =>
  h ? `${h.slice(0, n)}…${h.slice(-n)}` : "—";

export const CHANGE_STATUS_LABEL: Record<ChangeStatus | PublicationStatus, string> = {
  local: "Assinada · local",
  draft: "Draft",
  ready: "Ready to publish",
  awaiting_signature: "Awaiting signature",
  submitted: "Submitted",
  confirmed: "Confirmed",
};

export const CHANGE_TYPE_LABEL: Record<ChangeType, string> = {
  addition: "Adição",
  removal: "Remoção",
  modification: "Modificação",
  update: "Atualização",
};

export const INTEGRITY_LABEL: Record<IntegrityState, string> = {
  valid: "Íntegro",
  divergent: "Divergente",
  unverified: "Não verificado",
};
