"use client";

import { useState } from "react";
import { BadgeCheck, MessageCircle, MoreHorizontal, PhoneCall, Plus, RotateCcw, Search, Trash2, Users, BellRing } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { inr, type Invoice, type InvoiceStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

const FILTERS: { id: string; label: string; match: InvoiceStatus[] | null }[] = [
  { id: "all", label: "All", match: null },
  { id: "unpaid", label: "Not paid", match: ["OVERDUE", "RINGING", "NEGOTIATING"] },
  { id: "promised", label: "Promised", match: ["PROMISED"] },
  { id: "you", label: "Needs you", match: ["ESCALATED"] },
  { id: "paid", label: "Paid", match: ["PAID"] },
];

export interface CustomerActions {
  onCall: (id: string) => void;
  onMessage: (id: string) => void;
  onRemind: (id: string) => void;
  onPaid: (id: string) => void;
  onReset: (id: string) => void;
  onRemove: (inv: Invoice) => void;
}

interface CustomersProps extends CustomerActions {
  invoices: Invoice[];
  busy: boolean;
  flash: string | null;
  onAdd: () => void;
  onSamples: () => void;
}

/** One obvious next step per customer; everything else lives in the "⋯" menu. */
function Actions({ inv, busy, onCall, onMessage, onRemind, onPaid, onReset, onRemove }: CustomerActions & { inv: Invoice; busy: boolean }) {
  const inCall = inv.status === "RINGING" || inv.status === "NEGOTIATING";
  return (
    <div className="flex items-center justify-end gap-2">
      {inv.status === "OVERDUE" && <Button className="@max-3xl:flex-1" onClick={() => onCall(inv.id)} disabled={busy}><PhoneCall /> Call</Button>}
      {inv.status === "PROMISED" && (inv.follow_up_due
        ? <Button className="@max-3xl:flex-1" onClick={() => onRemind(inv.id)}><BellRing /> Send reminder</Button>
        : <Button className="@max-3xl:flex-1" variant="secondary" onClick={() => onMessage(inv.id)}><MessageCircle /> Send message</Button>)}
      {inv.status === "ESCALATED" && <Button className="@max-3xl:flex-1" variant="secondary" asChild><a href={`tel:${inv.customer_phone}`}><PhoneCall /> Call them yourself</a></Button>}
      {!inCall && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="outline" aria-label={`More options for ${inv.customer_name}`}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {inv.status === "PROMISED" && <DropdownMenuItem onSelect={() => onPaid(inv.id)}><BadgeCheck /> They have paid</DropdownMenuItem>}
            {(inv.status === "ESCALATED" || inv.status === "PAID" || inv.status === "PROMISED") && <DropdownMenuItem onSelect={() => onReset(inv.id)}><RotateCcw /> Mark as not paid</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => onRemove(inv)}><Trash2 /> Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

const promise = (i: Invoice) =>
  i.status === "PAID" ? `Paid ${inr(i.amount_ngn)} in full`
  : i.status !== "PROMISED" ? false
  : i.paid_ngn ? `Paid ${inr(i.paid_ngn)}, still owes ${inr(i.amount_ngn - i.paid_ngn)}`
  : `Pays ${inr(i.agreed_deposit_ngn)} now, rest: ${i.promised_balance_date}`;

export function CustomersView({ invoices, busy, flash, onAdd, onSamples, ...actions }: CustomersProps) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const match = FILTERS.find((f) => f.id === filter)?.match;
  const q = query.trim().toLowerCase();
  const rows = invoices.filter((i) => (!match || match.includes(i.status)) && (!q || `${i.customer_name} ${i.item_description}`.toLowerCase().includes(q)));

  if (!invoices.length) {
    return (
      <Card className="items-center border-dashed text-center">
        <Users className="size-10 text-muted-foreground" aria-hidden />
        <CardHeader className="w-full justify-items-center">
          <CardTitle className="font-display text-lg">No customers yet</CardTitle>
          <CardDescription className="max-w-sm">Add a customer who owes you money, or try with samples to see how it works.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={onAdd}><Plus /> Add customer</Button>
          <Button variant="outline" onClick={onSamples}>Try with sample customers</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="@container space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or item" aria-label="Search customers" className="pl-9" />
        </div>
        <Button onClick={onAdd}><Plus /> Add customer</Button>
      </div>

      <Tabs value={filter} onValueChange={setFilter}>
        {/* wraps rather than scrolls, so no filter is ever hidden off screen */}
          <TabsList className="h-auto! w-full flex-wrap justify-start md:w-fit">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.id} value={f.id} className="h-10 flex-none px-3 md:h-9">
                {f.label} <span className="num text-xs text-muted-foreground">{invoices.filter((i) => !f.match || f.match.includes(i.status)).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
      </Tabs>

      {!rows.length && <p className="py-10 text-center text-sm text-muted-foreground">No customers match.</p>}

      {/* narrow: one card per customer */}
      <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @3xl:hidden">
        {rows.map((i) => (
          <li key={i.id} className="min-w-0">
            <Card className={cn("gap-3 py-4", flash === i.id && "row-flash")}>
              <CardContent className="space-y-3 px-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{i.customer_name}</p>
                    <p className="truncate text-sm text-muted-foreground">{i.item_description}</p>
                  </div>
                  <StatusBadge status={i.status} />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="num text-2xl font-semibold">{inr(i.amount_ngn)}</p>
                  <p className="text-sm text-muted-foreground">{i.days_overdue} days late</p>
                </div>
                {promise(i) && <p className="rounded-lg bg-success px-3 py-2 text-sm text-success-foreground">{promise(i)}</p>}
                <Actions inv={i} busy={busy} {...actions} />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      {/* wide: table */}
      {rows.length > 0 && (
        <Card className="hidden overflow-hidden py-0 @3xl:block">
          <Table>
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="pl-4">Customer</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4 text-right">What to do</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id} className={cn(flash === i.id && "row-flash")}>
                  <TableCell className="max-w-56 py-3 pl-4">
                    <p className="truncate font-medium">{i.customer_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{i.item_description}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    <p className="num font-medium">{inr(i.amount_ngn)}</p>
                    <p className="text-xs text-muted-foreground">{i.days_overdue} days late</p>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <StatusBadge status={i.status} />
                    {promise(i) && <p className="mt-1 text-xs text-success-foreground">{promise(i)}</p>}
                  </TableCell>
                  <TableCell className="pr-4"><Actions inv={i} busy={busy} {...actions} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
