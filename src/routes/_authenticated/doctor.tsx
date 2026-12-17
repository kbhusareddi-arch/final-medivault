import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  Calendar,
  FileText,
  FlaskConical,
  HeartPulse,
  Phone,
  Pill,
  Plus,
  ScanLine,
  ShieldCheck,
  Siren,
  Stethoscope,
  Trash2,
  User,
} from "lucide-react";
import { differenceInYears, format } from "date-fns";

import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { scanQrToken } from "@/lib/qr.functions";
import { AppShell, PageHeader } from "@/components/app/AppShell";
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
      { title: "Doctor Portal — MediVault AI" },
      { name: "description", content: "Scan a patient QR, review authorized medical history and prescribe safely." },
      { property: "og:title", content: "Doctor Portal — MediVault AI" },
      { property: "og:description", content: "Scan a patient QR, review authorized history and prescribe safely." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DoctorDashboard,
});

type Medicine = { name: string; dosage: string; frequency: string; duration: string };

type ScannedSession = {
  patientId: string;
  patientName: string;
  patientUid: string;
  consentId: string | null;
  expiresAt: string;
  contact: { phone: string | null; avatar_url: string | null };
  initialData: {
    patient: any;
    reports: Report[];
    consultations: any[];
    prescriptions: any[];
    labRequests: any[];
  };
};

function computeAge(dob: string | null | undefined): string {
  if (!dob) return "—";
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return "—";
  const years = differenceInYears(new Date(), parsed);
  return years >= 0 ? `${years} yrs` : "—";
}

function DoctorDashboard() {
  const { user, fullName } = useSession();
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const [purpose, setPurpose] = useState("Consultation");
  const [session, setSession] = useState<ScannedSession | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([
    { name: "", dosage: "", frequency: "", duration: "" },
  ]);

  const scan = useServerFn(scanQrToken);

  const scanMutation = useMutation({
    mutationFn: (override?: string) => scan({ data: { token: override ?? token, purpose } }),
    onSuccess: (result) => {
      setSession({
        patientId: result.patientId,
        patientName: result.patientName,
        patientUid: result.patientUid,
        consentId: result.consentId,
        expiresAt: result.expiresAt,
        contact: result.contact,
        initialData: {
          patient: result.patient,
          reports: result.reports as Report[],
          consultations: result.consultations,
          prescriptions: result.prescriptions,
          labRequests: result.labRequests,
        },
      });
      toast.success(`Verified ${result.patientName} (${result.patientUid}) — record unlocked.`);
      queryClient.invalidateQueries({ queryKey: ["doctor-record", result.patientId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { data: record } = useQuery({
    queryKey: ["doctor-record", session?.patientId],
    enabled: !!session,
    initialData: session?.initialData,
    refetchInterval: 10_000,
    queryFn: async () => {
      const [patient, reports, consultations, prescriptions, labRequests] = await Promise.all([
        supabase.from("patients").select("*").eq("id", session!.patientId).maybeSingle(),
        supabase
          .from("reports")
          .select("*")
          .eq("patient_id", session!.patientId)
          .order("report_date", { ascending: false }),
        supabase
          .from("consultations")
          .select("*")
          .eq("patient_id", session!.patientId)
          .order("created_at", { ascending: false }),
        supabase
          .from("prescriptions")
          .select("*")
          .eq("patient_id", session!.patientId)
          .order("created_at", { ascending: false }),
        supabase
          .from("lab_requests")
          .select("*")
          .eq("patient_id", session!.patientId)
          .order("created_at", { ascending: false }),
      ]);

      return {
        patient: patient.data ?? session!.initialData.patient,
        reports: (reports.data ?? session!.initialData.reports) as Report[],
        consultations: consultations.data ?? session!.initialData.consultations,
        prescriptions: prescriptions.data ?? session!.initialData.prescriptions,
        labRequests: labRequests.data ?? session!.initialData.labRequests,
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
      queryClient.invalidateQueries({ queryKey: ["doctor-record", session?.patientId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Clear active session if consent window expires
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!session) return;
    const id = setInterval(() => setNowTick(Date.now()), 5000);
    return () => clearInterval(id);
  }, [session]);

  const patient = record?.patient;
  const expired = Boolean(session?.expiresAt && new Date(session.expiresAt).getTime() <= nowTick);
  const unlocked = Boolean(session && patient && !expired);

  const timeline: TimelineItem[] = unlocked
    ? [
        ...(record?.consultations ?? []).map((c: any) => ({
          id: `c-${c.id}`,
          date: c.created_at,
          kind: "consultation" as const,
          title: c.diagnosis || "Consultation",
          detail: [c.doctor_name, c.advice].filter(Boolean).join(" · "),
        })),
        ...(record?.reports ?? []).map((r) => ({
          id: `r-${r.id}`,
          date: r.report_date,
          kind: "report" as const,
          title: r.title,
          detail: r.ai_summary ?? r.category,
        })),
      ]
    : [];

  return (
    <AppShell>
      <PageHeader
        title="Doctor Portal"
        description="Scan a patient's MediVault QR code to verify identity and access authorized medical records."
      />

      <div className="glass-card mb-6 space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold">
          <ScanLine className="size-4 text-emerald-600" /> Scan Patient QR
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto]">
          <Input
            value={token}
            maxLength={2000}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste scanned MV1 token or use camera / image upload…"
          />
          <Input
            value={purpose}
            maxLength={200}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Visit purpose"
          />
          <Button
            onClick={() => scanMutation.mutate(undefined)}
            disabled={!token || scanMutation.isPending}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
          >
            {scanMutation.isPending ? "Verifying…" : "Verify & Open Record"}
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
            QR signatures are verified server-side and every clinical access is audit-logged.
          </p>
        </div>
      </div>

      {unlocked && patient && (
        <>
          {/* Patient Profile Card */}
          <section className="glass-card mb-6 border-2 border-emerald-500/30 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                {session?.contact.avatar_url ? (
                  <img
                    src={session.contact.avatar_url}
                    alt={patient.full_name}
                    className="size-16 rounded-2xl border border-emerald-500/30 object-cover"
                  />
                ) : (
                  <div className="flex size-16 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700">
                    <User className="size-8" />
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold">{patient.full_name}</h2>
                    {patient.emergency_mode && (
                      <Badge variant="destructive" className="gap-1">
                        <Siren className="size-3" /> Emergency Mode
                      </Badge>
                    )}
                    <Badge className="bg-emerald-600 text-white">
                      <ShieldCheck className="mr-1 size-3" /> Authorized Access
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-sm text-muted-foreground">
                    ID: {patient.patient_uid}
                  </p>
                </div>
              </div>

              <div className="text-right text-xs text-muted-foreground">
                <p>Session valid until</p>
                <p className="font-medium text-foreground">
                  {format(new Date(session!.expiresAt), "d MMM yyyy, HH:mm")}
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 border-t border-border/60 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <p className="text-xs text-muted-foreground">Age / DOB</p>
                <p className="font-medium">
                  {computeAge(patient.dob)}{" "}
                  {patient.dob ? `(${format(new Date(patient.dob), "d MMM yyyy")})` : ""}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Gender</p>
                <p className="font-medium">{patient.gender || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Blood Group</p>
                <p className="font-semibold text-destructive">{patient.blood_group || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Contact</p>
                <p className="font-medium">
                  {session?.contact.phone || patient.emergency_contact_phone || "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Address</p>
                <p className="truncate font-medium">{patient.address || "—"}</p>
              </div>
            </div>
          </section>

          {/* 6-Tab Clinical Workspace */}
          <Tabs defaultValue="overview">
            <TabsList className="flex-wrap">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="history">Medical History</TabsTrigger>
              <TabsTrigger value="prescriptions">Prescriptions</TabsTrigger>
              <TabsTrigger value="reports">Lab Reports</TabsTrigger>
              <TabsTrigger value="allergies">Allergies</TabsTrigger>
              <TabsTrigger value="emergency">Emergency Details</TabsTrigger>
            </TabsList>

            {/* 1. Overview */}
            <TabsContent value="overview" className="mt-6 space-y-6">
              {(patient.allergies?.length ?? 0) > 0 && (
                <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
                  <div>
                    <p className="font-semibold text-destructive">Allergy Warning</p>
                    <p className="text-foreground">{patient.allergies.join(", ")}</p>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="glass-card p-4">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <AlertTriangle className="size-3.5 text-destructive" /> Known Allergies
                  </p>
                  <p className="mt-2 font-semibold">
                    {patient.allergies?.length ? patient.allergies.join(", ") : "None reported"}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <HeartPulse className="size-3.5 text-primary" /> Chronic Conditions
                  </p>
                  <p className="mt-2 font-semibold">
                    {patient.chronic_conditions?.length
                      ? patient.chronic_conditions.join(", ")
                      : "None reported"}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Pill className="size-3.5 text-emerald-600" /> Current Medications
                  </p>
                  <p className="mt-2 font-semibold">
                    {patient.current_medications?.length
                      ? patient.current_medications.join(", ")
                      : "None reported"}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <FileText className="size-3.5 text-primary" /> Reports & Visits
                  </p>
                  <p className="mt-2 font-semibold">
                    {record?.reports.length ?? 0} reports · {record?.consultations.length ?? 0} visits
                  </p>
                </div>
              </div>

              <AiSummaryCard patientId={session!.patientId} autoRun />

              {/* New Consultation & Prescription */}
              <form
                className="glass-card space-y-5 p-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  save.mutate(new FormData(e.currentTarget));
                }}
              >
                <div className="flex items-center gap-2">
                  <Stethoscope className="size-5 text-emerald-600" />
                  <h3 className="text-lg font-semibold">New Consultation & Prescription</h3>
                </div>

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
                              prev.map((row, idx) =>
                                idx === i ? { ...row, [field]: e.target.value } : row,
                              ),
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setMedicines((prev) => [
                        ...prev,
                        { name: "", dosage: "", frequency: "", duration: "" },
                      ])
                    }
                  >
                    <Plus className="mr-1.5 size-4" /> Add medicine
                  </Button>
                </div>

                <MedicationSafetyPanel
                  patientId={session!.patientId}
                  medicines={medicines.map((m) => m.name.trim()).filter(Boolean)}
                  allergies={patient.allergies ?? []}
                  conditions={patient.chronic_conditions ?? []}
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
                  <Label htmlFor="advice">Consultation Advice</Label>
                  <Textarea id="advice" name="advice" maxLength={2000} rows={3} />
                </div>

                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? "Saving…" : "Save consultation & prescription"}
                </Button>
              </form>
            </TabsContent>

            {/* 2. Medical History */}
            <TabsContent value="history" className="mt-6 space-y-6">
              <div className="glass-card p-6">
                <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                  <Activity className="size-5 text-emerald-600" /> Medical Timeline
                </h3>
                <MedicalTimeline items={timeline} />
              </div>

              <div className="glass-card p-6">
                <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                  <Calendar className="size-5 text-primary" /> Previous Consultations
                </h3>
                {(record?.consultations ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No prior consultations recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {record!.consultations.map((c: any) => (
                      <div key={c.id} className="rounded-xl border border-border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">{c.diagnosis || "Consultation"}</p>
                          <span className="text-xs text-muted-foreground">
                            {format(new Date(c.created_at), "d MMM yyyy, HH:mm")}
                          </span>
                        </div>
                        {c.symptoms && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            <span className="font-medium text-foreground">Symptoms:</span> {c.symptoms}
                          </p>
                        )}
                        {c.advice && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            <span className="font-medium text-foreground">Advice:</span> {c.advice}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-muted-foreground">
                          Doctor: {c.doctor_name || "Clinician"}
                          {c.follow_up_date
                            ? ` · Follow-up: ${format(new Date(c.follow_up_date), "d MMM yyyy")}`
                            : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* 3. Prescriptions */}
            <TabsContent value="prescriptions" className="mt-6 space-y-6">
              <div className="glass-card p-6">
                <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                  <Pill className="size-5 text-emerald-600" /> Previous Prescriptions
                </h3>
                {(record?.prescriptions ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No prescriptions issued yet.</p>
                ) : (
                  <div className="space-y-3">
                    {record!.prescriptions.map((rx: any) => (
                      <div key={rx.id} className="rounded-xl border border-border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">
                            Prescribed by {rx.doctor_name || "Doctor"}
                          </p>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary">{rx.status}</Badge>
                            <span className="text-xs text-muted-foreground">
                              {format(new Date(rx.created_at), "d MMM yyyy")}
                            </span>
                          </div>
                        </div>
                        <ul className="mt-3 space-y-1 text-sm">
                          {(Array.isArray(rx.medicines) ? rx.medicines : []).map(
                            (m: Medicine, idx: number) => (
                              <li key={idx} className="text-muted-foreground">
                                <span className="font-medium text-foreground">{m.name}</span>{" "}
                                {[m.dosage, m.frequency, m.duration].filter(Boolean).join(" · ")}
                              </li>
                            ),
                          )}
                        </ul>
                        {rx.notes && (
                          <p className="mt-2 text-xs text-muted-foreground">Notes: {rx.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* 4. Lab Reports */}
            <TabsContent value="reports" className="mt-6 space-y-6">
              <ReportsPanel
                patientId={session!.patientId}
                reports={record?.reports ?? []}
                canUpload={false}
                canAnalyze
                ownerUserId={user!.id}
              />

              <div className="glass-card p-6">
                <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                  <FlaskConical className="size-5 text-primary" /> Lab Test Requests
                </h3>
                {(record?.labRequests ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No lab requests recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {record!.labRequests.map((lab: any) => (
                      <div key={lab.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-4">
                        <div>
                          <p className="font-medium">{(lab.tests ?? []).join(", ")}</p>
                          <p className="text-xs text-muted-foreground">
                            Requested by {lab.doctor_name || "Doctor"} ·{" "}
                            {format(new Date(lab.created_at), "d MMM yyyy")}
                          </p>
                        </div>
                        <Badge variant="secondary">{lab.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* 5. Allergies */}
            <TabsContent value="allergies" className="mt-6 grid gap-4 md:grid-cols-3">
              <div className="glass-card border-destructive/30 p-6">
                <h3 className="flex items-center gap-2 font-semibold text-destructive">
                  <AlertTriangle className="size-4" /> Known Allergies
                </h3>
                {(patient.allergies ?? []).length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No allergies recorded.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {patient.allergies.map((a: string) => (
                      <li key={a} className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                        {a}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="glass-card p-6">
                <h3 className="flex items-center gap-2 font-semibold">
                  <HeartPulse className="size-4 text-primary" /> Existing Conditions
                </h3>
                {(patient.chronic_conditions ?? []).length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No chronic conditions recorded.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {patient.chronic_conditions.map((c: string) => (
                      <li key={c} className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">
                        {c}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="glass-card p-6">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Pill className="size-4 text-emerald-600" /> Current Medications
                </h3>
                {(patient.current_medications ?? []).length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No current medications recorded.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {patient.current_medications.map((m: string) => (
                      <li key={m} className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">
                        {m}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </TabsContent>

            {/* 6. Emergency Details */}
            <TabsContent value="emergency" className="mt-6">
              <div className="glass-card border-2 border-destructive/30 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-lg font-semibold text-destructive">
                    <Siren className="size-5" /> Critical Emergency Information
                  </h3>
                  <Badge variant={patient.emergency_mode ? "destructive" : "secondary"}>
                    {patient.emergency_mode ? "Emergency Mode Active" : "Standard Care Session"}
                  </Badge>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-border p-4">
                    <p className="text-xs text-muted-foreground">Blood Group</p>
                    <p className="mt-1 text-2xl font-bold text-destructive">
                      {patient.blood_group || "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border p-4">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Phone className="size-3.5" /> Emergency Contact
                    </p>
                    <p className="mt-1 font-semibold">
                      {patient.emergency_contact_name || "Not provided"}
                    </p>
                    <p className="font-mono text-sm text-muted-foreground">
                      {patient.emergency_contact_phone || "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                    <p className="text-xs font-medium text-destructive">Critical Allergies</p>
                    <p className="mt-1 font-semibold">
                      {patient.allergies?.length ? patient.allergies.join(", ") : "None reported"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border p-4">
                    <p className="text-xs text-muted-foreground">Important Medical Conditions</p>
                    <p className="mt-1 font-semibold">
                      {patient.chronic_conditions?.length
                        ? patient.chronic_conditions.join(", ")
                        : "None reported"}
                    </p>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}
    </AppShell>
  );
}
