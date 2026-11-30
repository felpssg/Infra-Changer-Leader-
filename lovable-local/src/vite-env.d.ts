/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public base URL of the ICTL ledger backend (HTTPS). No secrets. */
  readonly VITE_LEDGER_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
