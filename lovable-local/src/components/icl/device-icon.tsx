import { Cloud, Router, Server, Shield, Network, Wifi, Square, type LucideIcon } from "lucide-react";
import type { DeviceType } from "@/lib/icl/types";

export const DEVICE_ICON: Record<DeviceType, LucideIcon> = {
  router: Router,
  switch: Network,
  firewall: Shield,
  server: Server,
  access_point: Wifi,
  cloud: Cloud,
  other: Square,
};

export function DeviceIcon({ type, className }: { type: DeviceType; className?: string }) {
  const Icon = DEVICE_ICON[type] ?? Server;
  return <Icon className={className} />;
}
