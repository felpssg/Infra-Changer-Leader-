import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  FileStack,
  GitCommitHorizontal,
  KeyRound,
  LayoutDashboard,
  Network,
  ScanSearch,
  Settings,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type Item = { title: string; url: string; icon: LucideIcon; phase?: string };

const CORE: Item[] = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Topologias", url: "/infraestrutura", icon: Network },
  { title: "Alterações", url: "/mudancas", icon: GitCommitHorizontal },
  { title: "Comparação", url: "/comparacao", icon: FileStack },
];

const LATER: Item[] = [
  { title: "Verificação", url: "/verificacao", icon: ScanSearch },
  { title: "Auditoria", url: "/auditoria", icon: Activity },
  { title: "Acesso", url: "/acesso", icon: KeyRound },
];

const EXTRA: Item[] = [
  { title: "Configurações", url: "/configuracoes", icon: Settings },
];

export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const path = useRouterState({ select: (r) => r.location.pathname });
  const isActive = (url: string) => (url === "/" ? path === "/" : path.startsWith(url));

  const renderItems = (items: Item[]) =>
    items.map((item) => (
      <SidebarMenuItem key={item.url}>
        <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
          <Link to={item.url} onClick={() => { if (isMobile) setOpenMobile(false); }}>
            <item.icon />
            <span>{item.title}</span>
            {item.phase && !collapsed && (
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">{item.phase}</span>
            )}
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    ));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link to="/" onClick={() => { if (isMobile) setOpenMobile(false); }} className="flex items-center gap-2.5 px-1 py-1.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-md bg-brand text-primary-foreground">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2}>
              <rect x="3" y="3" width="6" height="6" rx="1" />
              <rect x="15" y="3" width="6" height="6" rx="1" />
              <rect x="9" y="15" width="6" height="6" rx="1" />
              <path d="M6 9v3h12V9M12 12v3" />
            </svg>
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <p className="font-display text-base font-semibold">ICTL</p>
              <p className="text-[10px] text-muted-foreground">Infrastructure Change Ledger · PoC</p>
            </div>
          )}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Operação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(CORE)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Governança</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(LATER)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>{renderItems(EXTRA)}</SidebarMenu>
        {!collapsed ? (
          <div className="rounded-md border border-primary/50 bg-accent p-2.5 text-[11px] leading-snug text-foreground">
            Rede <strong>Cardano Preview</strong> (testnet). Mainnet não é utilizada.
          </div>
        ) : (
          <div className="mx-auto size-2 rounded-full bg-primary" title="Cardano Preview" />
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
