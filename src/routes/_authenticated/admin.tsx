import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin dashboard — MediVault" },
      { name: "description", content: "System-wide audit trail, users and consent activity." },
      { property: "og:title", content: "Admin dashboard — MediVault" },
      { property: "og:description", content: "System-wide audit trail, users and consent activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  const { data } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: async () => {
      const [logs, consents, patients, roles] = await Promise.all([
        supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(60),
        supabase.from("consents").select("id, status"),
        supabase.from("patients").select("id"),
        supabase.from("user_roles").select("role"),
      ]);
      return {
        logs: logs.data ?? [],
        consents: consents.data ?? [],
        patients: patients.data ?? [],
        roles: roles.data ?? [],
      };
    },
  });

  const stats = [
    { label: "Registered patients", value: data?.patients.length ?? 0 },
    { label: "Accounts", value: data?.roles.length ?? 0 },
    {
      label: "Approved consents",
      value: (data?.consents ?? []).filter((c: any) => c.status === "approved").length,
    },
    { label: "Audit events", value: data?.logs.length ?? 0 },
  ];

  return (
    <AppShell>
      <PageHeader title="System administration" description="Security, consent and audit oversight." />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass-card p-5">
            <p className="text-3xl font-semibold">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="glass-card divide-y divide-border">
        <p className="p-4 font-semibold">Audit trail</p>
        {(data?.logs ?? []).length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">No audit events recorded yet.</p>
        )}
        {(data?.logs ?? []).map((log: any) => (
          <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{log.action}</p>
              <p className="text-sm text-muted-foreground">
                {log.entity_type ?? "system"} · {format(new Date(log.created_at), "d MMM yyyy, HH:mm")}
              </p>
            </div>
            <Badge variant="outline">{log.actor_role ?? "system"}</Badge>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
