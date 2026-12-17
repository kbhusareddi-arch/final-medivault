import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Pill } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/pharmacy")({
  head: () => ({
    meta: [
      { title: "Pharmacy dashboard — MediVault" },
      { name: "description", content: "Verify digital prescriptions and dispense medication safely." },
      { property: "og:title", content: "Pharmacy dashboard — MediVault" },
      { property: "og:description", content: "Verify digital prescriptions and dispense medication." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PharmacyDashboard,
});

function PharmacyDashboard() {
  const queryClient = useQueryClient();

  const { data: prescriptions = [] } = useQuery({
    queryKey: ["pharmacy-prescriptions"],
    queryFn: async () => {
      const { data } = await supabase
        .from("prescriptions")
        .select("*")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const dispense = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("prescriptions")
        .update({ status: "dispensed", dispensed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Prescription dispensed.");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <AppShell>
      <PageHeader title="Pharmacy" description="Digital prescriptions shared with your pharmacy." />
      <div className="space-y-3">
        {prescriptions.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No prescriptions to dispense.
          </p>
        )}
        {prescriptions.map((p: any) => (
          <div key={p.id} className="glass-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Prescribed by {p.doctor_name || "doctor"}</p>
                <p className="text-sm text-muted-foreground">
                  {format(new Date(p.created_at), "d MMM yyyy, HH:mm")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={p.status === "dispensed" ? "secondary" : "outline"}>{p.status}</Badge>
                {p.status !== "dispensed" && (
                  <Button size="sm" onClick={() => dispense.mutate(p.id)}>
                    Dispense
                  </Button>
                )}
              </div>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {(p.medicines ?? []).map((m: any, i: number) => (
                <li key={i} className="flex items-center gap-2">
                  <Pill className="size-3.5 text-primary" />
                  <span className="font-medium">{m.name}</span>
                  <span className="text-muted-foreground">
                    {m.dosage} · {m.frequency} · {m.duration}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
