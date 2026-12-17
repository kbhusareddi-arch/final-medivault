import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/hospital")({
  head: () => ({
    meta: [
      { title: "Hospital dashboard — MediVault" },
      { name: "description", content: "Appointments, patient flow and department activity at a glance." },
      { property: "og:title", content: "Hospital dashboard — MediVault" },
      { property: "og:description", content: "Appointments, patient flow and department activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HospitalDashboard,
});

function HospitalDashboard() {
  const { data } = useQuery({
    queryKey: ["hospital-overview"],
    queryFn: async () => {
      const [appointments, consultations, labs] = await Promise.all([
        supabase.from("appointments").select("*").order("scheduled_at", { ascending: true }).limit(50),
        supabase.from("consultations").select("id"),
        supabase.from("lab_requests").select("id, status"),
      ]);
      return {
        appointments: appointments.data ?? [],
        consultations: consultations.data ?? [],
        labs: labs.data ?? [],
      };
    },
  });

  const stats = [
    { label: "Scheduled appointments", value: data?.appointments.length ?? 0 },
    { label: "Consultations recorded", value: data?.consultations.length ?? 0 },
    { label: "Lab requests", value: data?.labs.length ?? 0 },
    {
      label: "Pending lab work",
      value: (data?.labs ?? []).filter((l: any) => l.status !== "completed").length,
    },
  ];

  return (
    <AppShell>
      <PageHeader title="Hospital operations" description="Live view of appointments and clinical activity." />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass-card p-5">
            <p className="text-3xl font-semibold">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="glass-card divide-y divide-border">
        <p className="p-4 font-semibold">Upcoming appointments</p>
        {(data?.appointments ?? []).length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">No appointments scheduled.</p>
        )}
        {(data?.appointments ?? []).map((a: any) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{a.doctor_name || a.department || "Appointment"}</p>
              <p className="text-sm text-muted-foreground">
                {format(new Date(a.scheduled_at), "EEE d MMM yyyy, HH:mm")} · {a.department ?? "—"}
              </p>
            </div>
            <Badge variant="outline">{a.status}</Badge>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
