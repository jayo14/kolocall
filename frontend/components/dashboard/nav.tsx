"use client";

import Link from "next/link";
import { Home, LogOut, MoreVertical, PhoneCall, Play, RotateCcw, SlidersHorizontal, Smartphone, Users } from "lucide-react";
import { Logo } from "@/components/logo";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export const VIEWS = [
  { id: "home", label: "Home", title: "Home", icon: Home },
  { id: "customers", label: "Customers", title: "Who owes you", icon: Users },
  { id: "calls", label: "Calls", title: "Live call", icon: PhoneCall },
  { id: "rules", label: "Rules", title: "Your rules", icon: SlidersHorizontal },
  { id: "phone", label: "Phone", title: "Connect a phone", icon: Smartphone },
] as const;
export type View = (typeof VIEWS)[number]["id"];

interface NavProps {
  view: View;
  onView: (v: View) => void;
  needsYou: number;
  live: boolean;
}

export interface MenuActions {
  onResetAll: () => void;
  onDemo: () => void;
  onLogout: () => void;
}

export function AccountMenu({ onResetAll, onDemo, onLogout, className }: MenuActions & { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="More options" className={cn("grid size-11 place-items-center rounded-xl hover:bg-muted", className)}>
        <MoreVertical className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={onDemo}><Play /> Play a demo call</DropdownMenuItem>
        <DropdownMenuItem onSelect={onResetAll}><RotateCcw /> Start all customers again</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout}><LogOut /> Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const dot = (id: View, needsYou: number, live: boolean) =>
  id === "customers" && needsYou ? String(needsYou) : id === "calls" && live ? "•" : null;

/** Desktop and tablet: the shadcn dashboard sidebar. */
export function AppSidebar({ view, onView, needsYou, live, business }: NavProps & { business: string }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-3">
        <Link href="/" className="rounded-lg group-data-[collapsible=icon]:hidden"><Logo tone="light" /></Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {VIEWS.map(({ id, label, icon: Icon }) => (
                <SidebarMenuItem key={id}>
                  <SidebarMenuButton
                    size="lg" tooltip={label} isActive={view === id} onClick={() => onView(id)}
                    aria-current={view === id ? "page" : undefined}
                    className="gap-3 px-3 text-base group-data-[collapsible=icon]:p-2! data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground"
                  >
                    <Icon aria-hidden /><span>{label}</span>
                  </SidebarMenuButton>
                  {dot(id, needsYou, live) && <SidebarMenuBadge className="top-3 text-sidebar-foreground">{dot(id, needsYou, live)}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="p-3 group-data-[collapsible=icon]:hidden">
        <p className="truncate text-sm font-medium" title={business}>{business || "Your business"}</p>
      </SidebarFooter>
    </Sidebar>
  );
}

/** Phones: big thumb-friendly tabs along the bottom. */
export function BottomNav({ view, onView, needsYou, live }: NavProps) {
  return (
    <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {VIEWS.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" onClick={() => onView(id)} aria-current={view === id ? "page" : undefined}
          className={cn("relative flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium", view === id ? "text-foreground" : "text-muted-foreground")}>
          <span className={cn("grid h-7 w-12 place-items-center rounded-full", view === id && "bg-primary")}>
            <Icon className="size-5" aria-hidden />
          </span>
          {label}
          {dot(id, needsYou, live) && (
            <span className="absolute top-1 right-1/2 -mr-7 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 text-destructive-foreground">{dot(id, needsYou, live)}</span>
          )}
        </button>
      ))}
    </nav>
  );
}
