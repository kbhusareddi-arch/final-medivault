import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { format } from "date-fns";
import { Bell, Check, CheckCheck, Clock, ShieldCheck, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { respondToConsent } from "@/lib/consent.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Notification = {
  id: string;
  title: string;
  body: string | null;
  kind: string;
  read: boolean;
  created_at: string;
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "consent", label: "Consent" },
  { id: "access", label: "Access expiry" },
  { id: "ai", label: "AI insights" },
] as const;

const ICON: Record<string, typeof Bell> = {
  consent: ShieldCheck,
  access: Clock,
  ai: Sparkles,
};

export function NotificationCenter({ consentActions = false }: { consentActions?: boolean }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");

  const { data = [], isLoading } = useQuery({
    queryKey: ["notification-center"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data ?? []) as Notification[];
    },
  });

  const { data: pending = [] } = useQuery({
    queryKey: ["notification-center-pending-consents"],
    enabled: consentActions,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data } = await supabase
        .from("consents")
        .select("id, requester_name, purpose, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const respondFn = useServerFn(respondToConsent);
  const respond = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: "approved" | "denied" }) =>
      respondFn({ data: { consentId: id, decision, hours: 24 } }),
    onSuccess: (_r, v) => {
      toast.success(
        v.decision === "approved"
          ? "Access allowed for 24 hours — the provider can now view your record."
          : "Access request denied.",
      );
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });


  const markAll = useMutation({
    mutationFn: async () => {
      await supabase.from("notifications").update({ read: true }).eq("read", false);
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const markOne = useMutation({
    mutationFn: async (id: string) => {
      await supabase.from("notifications").update({ read: true }).eq("id", id);
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const visible = filter === "all" ? data : data.filter((n) => n.kind === filter);
  const unread = data.filter((n) => !n.read).length;

  return (
    <section className="glass-card p-6" aria-label="Notification center">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <Bell className="size-4" aria-hidden="true" /> Notification center
          {unread > 0 && <Badge variant="secondary">{unread} unread</Badge>}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={unread === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          <CheckCheck className="mr-2 size-4" aria-hidden="true" /> Mark all read
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter notifications">
        {FILTERS.map((f) => (
          <Button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            size="sm"
            variant={filter === f.id ? "secondary" : "ghost"}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {consentActions && pending.length > 0 && (
        <ul className="mb-4 space-y-3">
          {pending.map((c: any) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/50 bg-warning/5 p-4"
            >
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 size-5 text-warning" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">{c.requester_name} scanned your QR</p>
                  <p className="text-sm text-muted-foreground">
                    Requesting access for: {c.purpose} · {format(new Date(c.created_at), "d MMM, HH:mm")}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: c.id, decision: "approved" })}
                >
                  <Check className="mr-1.5 size-4" aria-hidden="true" /> Allow
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: c.id, decision: "denied" })}
                >
                  <X className="mr-1.5 size-4" aria-hidden="true" /> Deny
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}



      {isLoading && <p className="p-6 text-center text-sm text-muted-foreground">Loading updates…</p>}

      {!isLoading && visible.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Nothing here yet. Consent updates, access expirations and AI extraction results appear here.
        </p>
      )}

      <ul className="space-y-3">
        {visible.map((n) => {
          const Icon = ICON[n.kind] ?? Bell;
          return (
            <li
              key={n.id}
              className={`flex items-start gap-3 rounded-xl border p-4 ${
                n.read ? "border-border" : "border-primary/40 bg-primary/5"
              }`}
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{n.title}</p>
                {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-xs text-muted-foreground">
                  {format(new Date(n.created_at), "d MMM yyyy, HH:mm")}
                </p>
              </div>
              {!n.read && (
                <Button size="sm" variant="ghost" onClick={() => markOne.mutate(n.id)}>
                  Mark read
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
