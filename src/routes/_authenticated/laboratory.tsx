import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { FlaskConical } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/laboratory")({
  head: () => ({
    meta: [
      { title: "Laboratory dashboard — MediVault" },
      { name: "description", content: "Process lab test requests and mark results as delivered." },
      { property: "og:title", content: "Laboratory dashboard — MediVault" },
      { property: "og:description", content: "Process lab test requests and deliver results." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LaboratoryDashboard,
});

function LaboratoryDashboard() {
  const queryClient = useQueryClient();

  const { data: requests = [] } = useQuery({
    queryKey: ["lab-requests"],
    queryFn: async () => {
      const { data } = await supabase
        .from("lab_requests")
        .select("*")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const update = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from("lab_requests")
        .update({ status, completed_at: status === "completed" ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Lab request updated.");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <AppShell>
      <PageHeader title="Laboratory" description="Test requests raised by doctors across MediVault." />
      <div className="space-y-3">
        {requests.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No lab requests yet.
          </p>
        )}
        {requests.map((r: any) => (
          <div key={r.id} className="glass-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <FlaskConical className="size-5 text-primary" />
              <div>
                <p className="font-medium">{(r.tests ?? []).join(", ")}</p>
                <p className="text-sm text-muted-foreground">
                  Requested by {r.doctor_name || "doctor"} ·{" "}
                  {format(new Date(r.created_at), "d MMM yyyy, HH:mm")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={r.status === "completed" ? "secondary" : "outline"}>{r.status}</Badge>
              {r.status !== "completed" && (
                <>
                  {r.status === "pending" && (
                    <Button size="sm" variant="outline" onClick={() => update.mutate({ id: r.id, status: "in_progress" })}>
                      Start
                    </Button>
                  )}
                  <Button size="sm" onClick={() => update.mutate({ id: r.id, status: "completed" })}>
                    Mark completed
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
