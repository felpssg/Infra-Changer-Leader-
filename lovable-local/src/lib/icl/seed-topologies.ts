import type { TopologyDocument } from "./types";

// Demonstration topologies (MOCK). Content strings are what gets hashed.
export const SEED_TOPOLOGIES = {
  "lab-v1": {
    name: "Laboratório de Redes",
    version: "v1.0",
    nodes: [
      { id: "R1", name: "rt-lab-01", type: "router", description: "Roteador de borda", x: 0, y: 0 },
      { id: "SW1", name: "sw-lab-01", type: "switch", description: "Switch de acesso 24p", x: 0, y: 160 },
      { id: "SRV1", name: "srv-lab-01", type: "server", description: "Servidor de testes", x: -160, y: 320 },
      { id: "AP1", name: "ap-lab-01", type: "access_point", description: "Wi-Fi bancadas", x: 160, y: 320 },
    ],
    links: [
      { source: "R1", target: "SW1", label: "1G" },
      { source: "SW1", target: "SRV1" },
      { source: "SW1", target: "AP1" },
    ],
  },
  "lab-v2": {
    name: "Laboratório de Redes",
    version: "v2.0",
    nodes: [
      { id: "NET", name: "Internet", type: "cloud", description: "Link ISP", x: 0, y: -160 },
      { id: "R1", name: "rt-lab-01", type: "router", description: "Roteador de borda", x: 0, y: 0 },
      { id: "FW1", name: "fw-lab-01", type: "firewall", description: "Firewall perimetral", x: 0, y: 160 },
      { id: "SW1", name: "sw-lab-01", type: "switch", description: "Switch de acesso 24p", x: 0, y: 320 },
      { id: "SRV1", name: "srv-lab-01", type: "server", description: "Servidor de testes", x: -160, y: 480 },
      { id: "AP1", name: "ap-lab-01", type: "access_point", description: "Wi-Fi bancadas", x: 160, y: 480 },
    ],
    links: [
      { source: "NET", target: "R1" },
      { source: "R1", target: "FW1", label: "1G" },
      { source: "FW1", target: "SW1", label: "1G" },
      { source: "SW1", target: "SRV1" },
      { source: "SW1", target: "AP1" },
    ],
  },
  "lab-v3": {
    name: "Laboratório de Redes",
    version: "v3.0",
    nodes: [
      { id: "NET", name: "Internet", type: "cloud", description: "Link ISP", x: 80, y: -160 },
      { id: "R1", name: "rt-lab-01", type: "router", description: "Roteador de borda (ativo)", x: 0, y: 0 },
      { id: "R2", name: "rt-lab-02", type: "router", description: "Roteador de borda (standby)", x: 160, y: 0 },
      { id: "FW1", name: "fw-lab-01", type: "firewall", description: "Firewall perimetral HA", x: 80, y: 160 },
      { id: "SW1", name: "sw-lab-01", type: "switch", description: "Switch de acesso 24p", x: 0, y: 320 },
      { id: "SW2", name: "sw-lab-02", type: "switch", description: "Switch redundante 24p", x: 160, y: 320 },
      { id: "SRV1", name: "srv-lab-01", type: "server", description: "Servidor de testes", x: -80, y: 480 },
      { id: "AP1", name: "ap-lab-01", type: "access_point", description: "Wi-Fi bancadas", x: 240, y: 480 },
    ],
    links: [
      { source: "NET", target: "R1" },
      { source: "NET", target: "R2" },
      { source: "R1", target: "FW1", label: "1G" },
      { source: "R2", target: "FW1", label: "1G" },
      { source: "FW1", target: "SW1", label: "10G" },
      { source: "FW1", target: "SW2", label: "10G" },
      { source: "SW1", target: "SW2", label: "LACP" },
      { source: "SW1", target: "SRV1" },
      { source: "SW2", target: "AP1" },
    ],
  },
  "dc-v1": {
    name: "Datacenter Principal",
    version: "v1.0",
    nodes: [
      { id: "CLOUD", name: "AWS sa-east-1", type: "cloud", description: "VPN site-to-site", x: 0, y: -160 },
      { id: "FW", name: "fw-dc-core", type: "firewall", description: "Cluster de firewall", x: 0, y: 0 },
      { id: "CORE", name: "sw-dc-core", type: "switch", description: "Core 40G", x: 0, y: 160 },
      { id: "DB", name: "srv-db-01", type: "server", description: "PostgreSQL", x: -200, y: 320 },
      { id: "APP", name: "srv-app-01", type: "server", description: "Aplicações", x: 0, y: 320 },
      { id: "BKP", name: "srv-bkp-01", type: "server", description: "Backup", x: 200, y: 320 },
    ],
    links: [
      { source: "CLOUD", target: "FW", label: "IPsec" },
      { source: "FW", target: "CORE", label: "40G" },
      { source: "CORE", target: "DB" },
      { source: "CORE", target: "APP" },
      { source: "CORE", target: "BKP" },
    ],
  },
  "hml-v1": {
    name: "Ambiente de Homologação",
    version: "v1.0",
    nodes: [
      { id: "R1", name: "rt-hml-01", type: "router", description: "Roteador", x: 0, y: 0 },
      { id: "SW1", name: "sw-hml-01", type: "switch", description: "Switch", x: 0, y: 160 },
      { id: "SRV1", name: "srv-hml-01", type: "server", description: "Staging", x: 0, y: 320 },
    ],
    links: [
      { source: "R1", target: "SW1" },
      { source: "SW1", target: "SRV1" },
    ],
  },
} satisfies Record<string, TopologyDocument>;

export type SeedKey = keyof typeof SEED_TOPOLOGIES;
export const SEED_KEYS = Object.keys(SEED_TOPOLOGIES) as SeedKey[];

export const seedContent = (key: SeedKey) => JSON.stringify(SEED_TOPOLOGIES[key], null, 2) + "\n";
