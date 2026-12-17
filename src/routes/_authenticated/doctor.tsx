import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, ScanLine, ShieldCheck, ShieldX, Trash2 } from "lucide-react";
import { format } from "date-fns";

import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { scanQrToken } from "@/lib/qr.functions";
import { expireConsent } from "@/lib/consent.functions";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { NotificationCenter } from "@/components/app/NotificationCenter";
import { AiSummaryCard } from "@/components/medical/AiSummaryCard";
import { QrScanner } from "@/components/medical/QrScanner";
import { MedicationSafetyPanel } from "@/components/medical/MedicationSafetyPanel";
import { MedicalTimeline, type TimelineItem } from "@/components/medical/MedicalTimeline";
import { ReportsPanel, type Report } from "@/components/medical/ReportsPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";


export const Route = createFileRoute("/_authenticated/doctor")({
  head: () => ({
    meta: [
      { title: "Doctor dashboard — MediVault" },
      { name: "description", content: "Scan a patient QR, review AI-summarised history and prescribe safely." },
      { property: "og:title", content: "Doctor dashboard — MediVault" },
      { property: "og:description", content: "Scan a patient QR, review history and prescribe safely." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DoctorDashboard,
});

type Medicine = { name: string; dosage: string; frequency: string; duration: string };

const STATUS_META: Record<string, { label: string; tone: string; dot: string }> = {
  pending: { label: "Waiting for patient approval", tone: "border-warning/40 text-warning", dot: "bg-warning" },
  approved: { label: "Consent approved", tone: "border-primary/40 text-primary", dot: "bg-primary" },
  denied: { label: "Consent denied", tone: "border-destructive/40 text-destructive", dot: "bg-destructive" },
  revoked: { label: "Access revoked by patient", tone: "border-destructive/40 text-destructive", dot: "bg-destructive" },
  expired: { label: "Access window expired", tone: "border-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

function formatRemaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
}

/** Live consent status indicator with a ticking expiry countdown. */
function ConsentStatusIndicator({
  status,
  expiresAt,
  patientName,
  patientUid,
}: {
  status: string;
  expiresAt: string | null;
  patientName: string;
  patientUid: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const meta = STATUS_META[status] ?? STATUS_META['pending']!;
  const remaining = expiresAt ? new Date(expiresAt).getTime() - now : null;
  const live = status === "approved" && remaining !== null && remaining > 0;

  return (
    <div
      className={`glass-card mb-6 flex flex-wrap items-center justify-between gap-3 border p-4 ${meta.tone}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span className="relative flex size-2.5">
          {status === "pending" && (
            <span className={`absolute inline-flex size-full animate-ping rounded-full ${meta.dot} opacity-75`} />
          )}
          <span className={`relative inline-flex size-2.5 rounded-full ${meta.dot}`} />
        </span>
        <div>
          <p className="text-sm font-semibold">{meta.label}</p>
          <p className="text-xs text-muted-foreground">
            {patientName} · {patientUid} · updates live
          </p>
        </div>
      </div>
      <div className="text-right">
        {live ? (
          <>
            <p className="font-mono text-sm font-semibold tabular-nums">{formatRemaining(remaining!)}</p>
            <p className="text-xs text-muted-foreground">
              expires {format(new Date(expiresAt!), "d MMM HH:mm")}
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {status === "approved" ? "No expiry set" : "No active access window"}
          </p>
        )}
      </div>
    </div>
  );
}

function DoctorDashboard() {
  const { user, fullName } = useSession();
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const [purpose, setPurpose] = useState("Consultation");
  const [session, setSession] = useState<{ patientId: string; patientName: string; patientUid: string; status: string } | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([{ name: "", dosage: "", frequency: "", duration: "" }]);

  const scan = useServerFn(scanQrToken);


  const scanMutation = useMutation({
    mutationFn: (override?: string) => scan({ data: { token: override ?? token, purpose } }),
    onSuccess: (result) => {
      setSession({
        patientId: result.patientId,
        patientName: result.patientName,
        patientUid: result.patientUid,
        status: result.status,
      });
      toast.success(
        result.status === "approved"
          ? "Consent already granted — record unlocked."
          : "Consent request sent to the patient.",
      );
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { data: record } = useQuery({
    queryKey: ["doctor-record", session?.patientId],
    enabled: !!session,
    refetchInterval: 5000,
    queryFn: async () => {
      const consents = await supabase
        .from("consents")
        .select("id, status, expires_at")
        .eq("patient_id", session!.patientId)
        .eq("requester_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const consentId = consents.data?.id ?? null;
      const consentStatus = consents.data?.status ?? "pending";
      const expiresAt = consents.data?.expires_at ?? null;
      const expired = Boolean(expiresAt && new Date(expiresAt).getTime() <= Date.now());
      const granted = consentStatus === "approved" && !expired;

      if (!granted) {
        return {
          consentId,
          patient: null,
          reports: [] as Report[],
          consultations: [] as any[],
          prescriptions: [] as any[],
          consentStatus: consentStatus === "approved" && expired ? "expired" : consentStatus,
          expiresAt,
        };
      }

      const [patient, reports, consultations, prescriptions] = await Promise.all([
        supabase.from("patients").select("*").eq("id", session!.patientId).maybeSingle(),
        supabase.from("reports").select("*").eq("patient_id", session!.patientId),
        supabase.from("consultations").select("*").eq("patient_id", session!.patientId),
        supabase.from("prescriptions").select("*").eq("patient_id", session!.patientId),
      ]);
      return {
        consentId,
        patient: patient.data,
        reports: (reports.data ?? []) as Report[],
        consultations: consultations.data ?? [],
        prescriptions: prescriptions.data ?? [],
        consentStatus: "approved",
        expiresAt,
      };
    },
  });





  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const { data: consultation, error } = await supabase
        .from("consultations")
        .insert({
          patient_id: session!.patientId,
          doctor_id: user!.id,
          doctor_name: fullName,
          symptoms: String(form.get("symptoms") ?? ""),
          diagnosis: String(form.get("diagnosis") ?? ""),
          advice: String(form.get("advice") ?? ""),
          follow_up_date: String(form.get("follow_up") || "") || null,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);

      const valid = medicines.filter((m) => m.name.trim());
      if (valid.length) {
        const { error: rxError } = await supabase.from("prescriptions").insert({
          consultation_id: consultation.id,
          patient_id: session!.patientId,
          doctor_id: user!.id,
          doctor_name: fullName,
          medicines: valid,
          notes: String(form.get("advice") ?? ""),
        });
        if (rxError) throw new Error(rxError.message);
      }

      const tests = String(form.get("tests") ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      if (tests.length) {
        await supabase.from("lab_requests").insert({
          patient_id: session!.patientId,
          doctor_id: user!.id,
          doctor_name: fullName,
          tests,
        });
      }
    },
    onSuccess: () => {
      toast.success("Consultation saved to the patient's record.");
      setMedicines([{ name: "", dosage: "", frequency: "", duration: "" }]);
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Ticks every second so the unlock closes the instant the window ends,
  // without waiting for the next 5s poll.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const expiresMs = record?.expiresAt ? new Date(record.expiresAt).getTime() : null;
  const liveExpired =
    record?.consentStatus === "approved" && expiresMs !== null && expiresMs <= nowTick;

  const status = liveExpired ? "expired" : (record?.consentStatus ?? session?.status ?? "pending");
  const unlocked = record?.consentStatus === "approved" && !!record?.patient && !liveExpired;

  // Marks the consent expired server-side (and notifies both sides) once per window.
  const expire = useServerFn(expireConsent);
  const expiryHandled = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!liveExpired || !record?.consentId) return;
    const key = `${record.consentId}-${record.expiresAt ?? ""}`;
    if (expiryHandled.current.has(key)) return;
    expiryHandled.current.add(key);
    toast.warning("Access window ended — the patient's record is locked again.");
    void expire({ data: { consentId: record.consentId } })
      .catch(() => undefined)
      .then(() => queryClient.invalidateQueries());
  }, [liveExpired, record?.consentId, record?.expiresAt, expire, queryClient]);




  const timeline: TimelineItem[] = unlocked
    ? [
        ...record!.consultations.map((c: any) => ({
          id: c.id,
          date: c.created_at,
          kind: "consultation" as const,
          title: c.diagnosis || "Consultation",
          detail: c.advice,
        })),
        ...record!.reports.map((r) => ({
          id: r.id,
          date: r.report_date,
          kind: "report" as const,
          title: r.title,
          detail: r.ai_summary ?? r.category,
        })),
      ]
    : [];

  return (
    <AppShell>
      <PageHeader title="Doctor dashboard" description="Scan a patient's QR to request access to their record." />

      <div className="glass-card mb-6 space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold">
          <ScanLine className="size-4" /> Scan patient QR
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto]">
          <Input
            value={token}
            maxLength={2000}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste the scanned MV1 token…"
          />
          <Input value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} />
          <Button onClick={() => scanMutation.mutate(undefined)} disabled={!token || scanMutation.isPending}>
            {scanMutation.isPending ? "Verifying…" : "Verify & request"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <QrScanner
            onDetected={(value) => {
              setToken(value);
              scanMutation.mutate(value);
            }}
          />
          <p className="text-xs text-muted-foreground">
            The signature and expiry are verified on the server. Records stay locked until the patient
            approves.
          </p>
        </div>
      </div>

      {session && (
        <ConsentStatusIndicator
          status={status}
          expiresAt={record?.expiresAt ?? null}
          patientName={session.patientName}
          patientUid={session.patientUid}
        />
      )}

      <div className="mb-6">
        <NotificationCenter />
      </div>


      {session && !unlocked && (
        <div
          className={`glass-card flex items-center gap-3 p-6 ${
            status === "denied" ? "border-destructive/40" : "border-warning/40"
          }`}
          role="status"
          aria-live="polite"
        >
          {status === "denied" ? (
            <ShieldX className="size-5 text-destructive" aria-hidden="true" />
          ) : (
            <ShieldCheck className="size-5 text-warning" aria-hidden="true" />
          )}
          <div>
            <p className="font-semibold">
              {status === "denied"
                ? `${session.patientName} declined this request`
                : status === "revoked"
                  ? `${session.patientName} revoked your access`
                  : status === "expired"
                    ? "Your access window has expired"
                    : `Waiting for ${session.patientName} to approve`}
            </p>
            <p className="text-sm text-muted-foreground">
              {status === "pending"
                ? `Patient ID ${session.patientUid} · this view unlocks automatically on approval.`
                : `Patient ID ${session.patientUid} · ask the patient to share a fresh QR code and scan again.`}
            </p>
          </div>
        </div>
      )}

      {unlocked && (
        <>
          <div className="glass-card mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <p className="text-lg font-semibold">{record!.patient!.full_name}</p>
              <p className="text-sm text-muted-foreground">
                {record!.patient!.patient_uid} · Blood {record!.patient!.blood_group || "—"} · Allergies:{" "}
                {record!.patient!.allergies.join(", ") || "none"}
              </p>
            </div>
            <Badge variant="secondary">
              Consent approved
              {record!.expiresAt ? ` · until ${format(new Date(record!.expiresAt), "d MMM HH:mm")}` : ""}
            </Badge>
          </div>

          <Tabs defaultValue="summary">
            <TabsList className="flex-wrap">
              <TabsTrigger value="summary">AI summary</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
              <TabsTrigger value="reports">Reports</TabsTrigger>
              <TabsTrigger value="consult">New consultation</TabsTrigger>
            </TabsList>

            <TabsContent value="summary" className="mt-6">
              <AiSummaryCard patientId={session!.patientId} autoRun />
            </TabsContent>

            <TabsContent value="history" className="mt-6">
              <MedicalTimeline items={timeline} />
            </TabsContent>

            <TabsContent value="reports" className="mt-6">
              <ReportsPanel
                patientId={session!.patientId}
                reports={record!.reports}
                canUpload={false}
                canAnalyze
                ownerUserId={user!.id}
              />
            </TabsContent>


            <TabsContent value="consult" className="mt-6">
              <form
                className="glass-card space-y-5 p-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  save.mutate(new FormData(e.currentTarget));
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="symptoms">Symptoms</Label>
                    <Input id="symptoms" name="symptoms" maxLength={500} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="diagnosis">Diagnosis</Label>
                    <Input id="diagnosis" name="diagnosis" required maxLength={500} />
                  </div>
                </div>

                <div className="space-y-3">
                  <Label>Prescription</Label>
                  {medicines.map((m, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_8rem_auto]">
                      {(["name", "dosage", "frequency", "duration"] as const).map((field) => (
                        <Input
                          key={field}
                          value={m[field]}
                          maxLength={200}
                          placeholder={field}
                          onChange={(e) =>
                            setMedicines((prev) =>
                              prev.map((row, idx) => (idx === i ? { ...row, [field]: e.target.value } : row)),
                            )
                          }
                        />
                      ))}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setMedicines((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setMedicines((prev) => [...prev, { name: "", dosage: "", frequency: "", duration: "" }])
                      }
                    >
                      <Plus className="mr-1.5 size-4" /> Add medicine
                    </Button>
                  </div>
                </div>

                <MedicationSafetyPanel
                  patientId={session!.patientId}
                  medicines={medicines.map((m) => m.name.trim()).filter(Boolean)}
                  allergies={record!.patient!.allergies ?? []}
                  conditions={record!.patient!.chronic_conditions ?? []}
                />


                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="tests">Lab tests to request (comma separated)</Label>
                    <Input id="tests" name="tests" maxLength={300} placeholder="CBC, HbA1c" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="follow_up">Follow-up date</Label>
                    <Input id="follow_up" name="follow_up" type="date" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="advice">Advice</Label>
                  <Textarea id="advice" name="advice" maxLength={2000} rows={3} />
                </div>

                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? "Saving…" : "Save consultation & prescription"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </>
      )}
    </AppShell>
  );
}
