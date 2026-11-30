import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Cip30Api, WalletSession } from "./wallet";

export interface WalletIdentity {
  provider: Pick<WalletSession["provider"], "id" | "name">;
  address: string;
}

/** Ephemeral wallet connection; it never implies backend authorization. */
export const useWallet = create<{
  session: WalletIdentity | null;
  api: Cip30Api | null;
  connect: (session: WalletSession) => void;
  disconnect: () => void;
}>()(
  persist(
    (set) => ({
      session: null,
      api: null,
      connect: (session) =>
        set({
          session: {
            provider: { id: session.provider.id, name: session.provider.name },
            address: session.address,
          },
          api: session.api,
        }),
      disconnect: () => set({ session: null, api: null }),
    }),
    {
      name: "icl-wallet-tab-session",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ session: state.session }),
      skipHydration: true,
    },
  ),
);
