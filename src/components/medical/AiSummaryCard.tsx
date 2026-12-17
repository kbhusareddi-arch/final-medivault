import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";

import { useServerFn } from "@tanstack/react-start";
import { Sparkles, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { generateHealthSummary } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function List({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Badge key={item} variant="secondary" className="font-normal">
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export function AiSummaryCard({ patientId, autoRun = false }: { patientId: string; autoRun?: boolean }) {
  const run = useServerFn(generateHealthSummary);
  const mutation = useMutation({
    mutationFn: () => run({ data: { patientId } }),
    onError: (error: Error) => toast.error(error.message),
  });

  const started = useRef<string | null>(null);
  const trigger = mutation.mutate;
  useEffect(() => {
    if (!autoRun || started.current === patientId) return;
    started.current = patientId;
    trigger();
  }, [autoRun, patientId, trigger]);

  const summary = mutation.data;

  return (
    <section className="glass-card p-6" aria-busy={mutation.isPending}>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="gradient-brand flex size-9 items-center justify-center rounded-xl">
            <Sparkles className="size-4 text-primary-foreground" />
          </span>
          <div>
            <h2 className="font-semibold">AI health summary</h2>
            <p className="text-xs text-muted-foreground">
              A 60-second, doctor-friendly overview of the whole record.
            </p>
          </div>
        </div>
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? "Analysing…" : summary ? "Regenerate" : "Generate summary"}
        </Button>
      </div>

      {summary && (
        <div className="mt-5 space-y-4">
          <p className="text-sm leading-relaxed">{summary.overview}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <List title="Key conditions" items={summary.keyConditions} />
            <List title="Allergies" items={summary.allergies} />
            <List title="Active medications" items={summary.activeMedications} />
            <List title="Recent findings" items={summary.recentFindings} />
          </div>
          {summary.watchOuts?.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning/10 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="size-4" /> Watch-outs
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm">
                {summary.watchOuts.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            AI-generated decision support. Always confirm against the source records.
          </p>
        </div>
      )}
    </section>
  );
}
