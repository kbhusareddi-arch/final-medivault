import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Loader2, PillBottle, ShieldCheck } from "lucide-react";
import { checkDrugSafety } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const RISK_STYLE: Record<string, string> = {
  low: "border-success/40 bg-success/10",
  moderate: "border-warning/40 bg-warning/10",
  high: "border-destructive/40 bg-destructive/10",
};

export function MedicationSafetyPanel({
  patientId,
  medicines,
  allergies,
  conditions,
}: {
  patientId: string;
  medicines: string[];
  allergies: string[];
  conditions: string[];
}) {
  const drugCheck = useServerFn(checkDrugSafety);
  const check = useMutation({
    mutationFn: () => drugCheck({ data: { patientId, medicines } }),
    onError: (error: Error) => toast.error(error.message),
  });

  const result = check.data;
  const hasMedicines = medicines.length > 0;

  return (
    <section
      className="space-y-4 rounded-xl border border-border p-5"
      aria-label="AI medication safety"
      aria-busy={check.isPending}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <PillBottle className="size-4" aria-hidden="true" /> AI medication safety
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={!hasMedicines || check.isPending}
          onClick={() => check.mutate()}
        >
          {check.isPending ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> Checking…
            </>
          ) : (
            "Check interactions & allergies"
          )}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="text-muted-foreground">Known allergies:</span>
        {allergies.length ? (
          allergies.map((a) => (
            <Badge key={a} variant="destructive">
              {a}
            </Badge>
          ))
        ) : (
          <span className="text-muted-foreground">none recorded</span>
        )}
        <span className="ml-2 text-muted-foreground">Conditions:</span>
        {conditions.length ? (
          conditions.map((c) => (
            <Badge key={c} variant="outline">
              {c}
            </Badge>
          ))
        ) : (
          <span className="text-muted-foreground">none recorded</span>
        )}
      </div>

      {!hasMedicines && (
        <p className="text-sm text-muted-foreground">
          Add at least one medicine above to screen it against this patient's allergies, conditions and
          current medications.
        </p>
      )}

      {result && (
        <div
          className={`space-y-2 rounded-xl border p-4 ${RISK_STYLE[result.overallRisk] ?? "border-border"}`}
          role="status"
          aria-live="polite"
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            {result.safeToProceed ? (
              <ShieldCheck className="size-4" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4" aria-hidden="true" />
            )}
            Overall risk: {result.overallRisk}
            {result.safeToProceed ? " · safe to proceed" : " · review before prescribing"}
          </p>

          <ul className="space-y-1 text-sm">
            {result.allergyConflicts.map((a, i) => (
              <li key={`a-${i}`}>
                <strong>Allergy conflict:</strong> {a.medicine} vs {a.allergy} — {a.note}
              </li>
            ))}
            {result.interactions.map((x, i) => (
              <li key={`i-${i}`}>
                <strong>{x.severity} interaction:</strong> {x.drugs.join(" + ")} — {x.note}
              </li>
            ))}
            {result.conditionCautions.map((c, i) => (
              <li key={`c-${i}`}>
                <strong>Condition caution:</strong> {c.medicine} — {c.note}
              </li>
            ))}
            {result.allergyConflicts.length === 0 &&
              result.interactions.length === 0 &&
              result.conditionCautions.length === 0 && <li>No conflicts detected for this combination.</li>}
          </ul>

          <p className="text-xs text-muted-foreground">
            Decision support only — always apply clinical judgement.
          </p>
        </div>
      )}
    </section>
  );
}
