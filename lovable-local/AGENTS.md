<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Architecture rules

- Domain logic lives in `src/lib/icl/`; route files coordinate UI and workflows.
- Local topology versions and original bytes live in IndexedDB, keyed by the connected wallet address. Zustand holds the active wallet's hydrated view. Persist only wallet identity in `sessionStorage`; keep CIP-30 API objects in memory.
- The upload calculates SHA-256 from original file bytes. Do not hash normalized JSON in place of the original file.
- Cardano transaction metadata contains only the ICTL version identifier, source hash, timestamp, and prior version identifier. Never send topology contents to Cardano.
- Backend routes in `ledger/api.py` build unsigned Preview transactions and query Blockfrost. The browser asks the CIP-30 wallet to sign and submit. Never load server mnemonics or private signing keys in the dashboard flow.
- Verification reads and validates metadata from the Cardano Preview transaction through `src/lib/icl/ledger-api.ts`. A local hash is never presented as blockchain proof; show MATCH only for a confirmed transaction whose metadata identifies the selected version.
- Public ledger data comes only from `src/lib/icl/ledger-api.ts`, which reads `VITE_LEDGER_API_BASE_URL`, validates responses, omits credentials, and calls only public chain routes.
- Keep `.env`, `.env.local`, wallet files, private storage and the working `data/registry.json` out of Git. Keep `.env.example` files free of real credentials.
- Every demonstration record carries `isMock: true` and renders a MOCK tag. Do not link mock or unsubmitted records to an Explorer.
- Seed hashes in `seed-hashes.ts` are generated from `seedContent()`; regenerate them when seed topologies change.
- React Flow is browser-only: render topologies through `TopologyView` (ClientOnly + lazy), never import `topology-canvas` from a route directly.
- Draw.io import runs in browser upload handlers using DOMParser and fflate raw DEFLATE. Preserve the original bytes separately from normalized/page-specific topology data.
- Topology identity uses node mxCell IDs and connector IDs; layout changes are reported separately from semantic node changes.
- Preserve route URLs and the shared sidebar responsive behavior while refining the UI.
