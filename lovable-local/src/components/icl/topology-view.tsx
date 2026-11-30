import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, type ComponentProps } from "react";

// React Flow is loaded only in the browser.
const TopologyCanvas = lazy(() =>
  import("./topology-canvas").then((m) => ({ default: m.TopologyCanvas })),
);

type Props = ComponentProps<typeof TopologyCanvas>;

function Placeholder() {
  return (
    <div className="grid h-[460px] w-full place-items-center rounded-md border bg-surface bg-grid font-mono text-xs text-muted-foreground">
      carregando topologia…
    </div>
  );
}

export function TopologyView(props: Props) {
  return (
    <ClientOnly fallback={<Placeholder />}>
      <Suspense fallback={<Placeholder />}>
        <TopologyCanvas {...props} />
      </Suspense>
    </ClientOnly>
  );
}
