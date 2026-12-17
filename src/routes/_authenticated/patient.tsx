import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { respondToConsent, revokeConsent } from "@/lib/consent.functions";
import { issueQrToken } from "@/lib/qr.functions";

import { format } from "date-fns";
import { toast } from "sonner";
import { CalendarDays, Check, Pill, ShieldCheck, Siren, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { NotificationCenter } from "@/components/app/NotificationCenter";
import { ConsentAuditTrail } from "@/components/medical/ConsentAuditTrail";
import { HealthCard } from "@/components/medical/HealthCard";
import { ReportsPanel, type Report } from "@/components/medical/ReportsPanel";
import { MedicalTimeline, type TimelineItem } from "@/components/medical/MedicalTimeline";
import { AiSummaryCard } from "@/components/medical/AiSummaryCard";
import { AssistantChat } from "@/components/medical/AssistantChat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/patient")({
  head: () => ({
    meta: [
      { title: "Patient dashboard — MediVault" },
      { name: "description", content: "Your digital health card, reports, timeline and consents." },
      { property: "og:title", content: "Patient dashboard — MediVault" },
      { property: "og:description", content: "Your digital health card, reports, timeline and consents." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PatientDashboard,
});

function toList(value: string) {
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function BookAppointment({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const scheduled = String(form.get("scheduled_at") || "");
    if (!scheduled) return;
    setSaving(true);
    const { error } = await supabase.from("appointments").insert({
      patient_id: patientId,
      doctor_name: String(form.get("doctor_name") || ""),
      department: String(form.get("department") || "") || null,
      scheduled_at: new Date(scheduled).toISOString(),
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    formEl.reset();
    toast.success("Appointment booked.");
    queryClient.invalidateQueries();
  }

  return (
    <form onSubmit={submit} className="glass-card grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
      <div className="space-y-1.5">
        <Label htmlFor="doctor_name">Doctor</Label>
        <Input id="doctor_name" name="doctor_name" placeholder="Dr. Mehta" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="department">Department</Label>
        <Input id="department" name="department" placeholder="Cardiology" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="scheduled_at">Date & time</Label>
        <Input id="scheduled_at" name="scheduled_at" type="datetime-local" required />
      </div>
      <Button type="submit" disabled={saving}>
        {saving ? "Booking…" : "Book"}
      </Button>
    </form>
  );
}


function CreateProfile({ userId, fullName }: { userId: string; fullName: string }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const issueQr = useServerFn(issueQrToken);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    const uid = `MV-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const { error } = await supabase.from("patients").insert({
      user_id: userId,
      patient_uid: uid,
      full_name: String(form.get("full_name")).trim() || fullName,
      dob: String(form.get("dob")) || null,
      gender: String(form.get("gender")) || null,
      blood_group: String(form.get("blood_group")) || null,
      allergies: toList(String(form.get("allergies") ?? "")),
      chronic_conditions: toList(String(form.get("chronic") ?? "")),
      current_medications: toList(String(form.get("medications") ?? "")),
      emergency_contact_name: String(form.get("ec_name")) || null,
      emergency_contact_phone: String(form.get("ec_phone")) || null,
    });
    if (error) {
      setSaving(false);
      toast.error(error.message);
      return;
    }
    try {
      await issueQr({ data: { ttlMinutes: 1440 } });
    } catch {
      /* HealthCard will also auto-issue if needed */
    }
    setSaving(false);
    toast.success("Digital health profile and QR card created.");
    queryClient.invalidateQueries();
  }

  async function quickCreateQr() {
    setSaving(true);
    try {
      await issueQr({ data: { ttlMinutes: 1440 } });
      toast.success("Your MediVault QR card is ready.");
      queryClient.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate QR card.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="glass-card mx-auto max-w-2xl space-y-5 p-6" onSubmit={submit}>
      <div>
        <h2 className="text-xl font-semibold">Create your digital health profile</h2>
        <p className="text-sm text-muted-foreground">
          This generates your unique Patient ID and encrypted QR health card.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="full_name">Full name</Label>
          <Input id="full_name" name="full_name" defaultValue={fullName} required maxLength={100} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dob">Date of birth</Label>
          <Input id="dob" name="dob" type="date" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gender">Gender</Label>
          <Input id="gender" name="gender" maxLength={30} placeholder="Female / Male / Other" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="blood_group">Blood group</Label>
          <Input id="blood_group" name="blood_group" maxLength={5} placeholder="O+" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="allergies">Allergies (comma separated)</Label>
          <Input id="allergies" name="allergies" maxLength={300} placeholder="Penicillin, peanuts" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="chronic">Chronic conditions</Label>
          <Input id="chronic" name="chronic" maxLength={300} placeholder="Type 2 diabetes" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="medications">Current medications</Label>
          <Input id="medications" name="medications" maxLength={300} placeholder="Metformin 500mg" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ec_name">Emergency contact name</Label>
          <Input id="ec_name" name="ec_name" maxLength={100} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ec_phone">Emergency contact phone</Label>
          <Input id="ec_phone" name="ec_phone" maxLength={20} />
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className="flex-1" disabled={saving}>
          {saving ? "Creating…" : "Create health card"}
        </Button>
        <Button type="button" variant="outline" onClick={quickCreateQr} disabled={saving}>
          Generate QR immediately
        </Button>
      </div>
    </form>
  );
}

function PatientDashboard() {
  const { user, fullName, loading } = useSession();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["patient-record", user?.id],
    enabled: !!user,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data: patient } = await supabase
        .from("patients")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (!patient) return { patient: null };

      const [reports, consultations, prescriptions, labs, appointments, consents] = await Promise.all([
        supabase.from("reports").select("*").eq("patient_id", patient.id).order("report_date", { ascending: false }),
        supabase.from("consultations").select("*").eq("patient_id", patient.id),
        supabase.from("prescriptions").select("*").eq("patient_id", patient.id).order("created_at", { ascending: false }),
        supabase.from("lab_requests").select("*").eq("patient_id", patient.id),
        supabase.from("appointments").select("*").eq("patient_id", patient.id).order("scheduled_at", { ascending: true }),
        supabase.from("consents").select("*").eq("patient_id", patient.id).order("created_at", { ascending: false }),
      ]);

      return {
        patient,
        reports: (reports.data ?? []) as Report[],
        consultations: consultations.data ?? [],
        prescriptions: prescriptions.data ?? [],
        labs: labs.data ?? [],
        appointments: appointments.data ?? [],
        consents: consents.data ?? [],
      };
    },
  });

  const respondFn = useServerFn(respondToConsent);
  const revokeFn = useServerFn(revokeConsent);

  const respond = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "denied" }) =>
      respondFn({ data: { consentId: id, decision: status, hours: 24 } }),
    onSuccess: (_result, variables) => {
      toast.success(
        variables.status === "approved"
          ? "Access granted for 24 hours. The provider has been notified."
          : "Access request declined.",
      );
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => revokeFn({ data: { consentId: id } }),
    onSuccess: () => {
      toast.success("Access revoked immediately.");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });


  if (loading || isLoading) {
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">Loading your record…</p>
      </AppShell>
    );
  }

  if (!data?.patient) {
    return (
      <AppShell>
        <CreateProfile userId={user!.id} fullName={fullName} />
      </AppShell>
    );
  }

  const patient = data.patient;
  const timeline: TimelineItem[] = [
    ...data.consultations!.map((c: any) => ({
      id: `c-${c.id}`,
      date: c.created_at,
      kind: "consultation" as const,
      title: `Consultation — ${c.diagnosis || "Diagnosis pending"}`,
      detail: [c.doctor_name, c.advice].filter(Boolean).join(" · "),
    })),
    ...data.reports!.map((r) => ({
      id: `r-${r.id}`,
      date: r.report_date,
      kind: "report" as const,
      title: r.title,
      detail: r.ai_summary ?? r.category,
    })),
    ...data.prescriptions!.map((p: any) => ({
      id: `p-${p.id}`,
      date: p.created_at,
      kind: "prescription" as const,
      title: `Prescription by ${p.doctor_name || "doctor"}`,
      detail: (p.medicines ?? []).map((m: any) => m.name).join(", "),
    })),
    ...data.labs!.map((l: any) => ({
      id: `l-${l.id}`,
      date: l.created_at,
      kind: "lab" as const,
      title: `Lab request — ${(l.tests ?? []).join(", ")}`,
      detail: `Status: ${l.status}`,
    })),
  ];

  const pendingConsents = data.consents!.filter((c: any) => c.status === "pending");

  return (
    <AppShell>
      <PageHeader
        title={`Hello, ${patient.full_name.split(" ")[0]}`}
        description={`Patient ID ${patient.patient_uid}`}
        action={
          <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-2">
            <Siren className="size-4 text-destructive" />
            <div className="text-sm">
              <p className="font-medium">Emergency QR mode</p>
              <p className="text-xs text-muted-foreground">Show critical info without consent</p>
            </div>
            <Switch
              checked={patient.emergency_mode}
              onCheckedChange={async (checked) => {
                await supabase.from("patients").update({ emergency_mode: checked }).eq("id", patient.id);
                queryClient.invalidateQueries();
              }}
            />
          </div>
        }
      />

      {pendingConsents.length > 0 && (
        <div className="mb-6 space-y-3">
          {pendingConsents.map((consent: any) => (
            <div
              key={consent.id}
              className="glass-card flex flex-wrap items-center justify-between gap-4 border-warning/40 p-4"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="size-5 text-warning" />
                <div>
                  <p className="font-semibold">{consent.requester_name} is requesting access</p>
                  <p className="text-sm text-muted-foreground">
                    Purpose: {consent.purpose} · expires{" "}
                    {format(new Date(consent.expires_at), "d MMM, HH:mm")}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: consent.id, status: "approved" })}
                >
                  <Check className="mr-1.5 size-4" aria-hidden="true" /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: consent.id, status: "denied" })}
                >
                  <X className="mr-1.5 size-4" aria-hidden="true" /> Deny
                </Button>

              </div>
            </div>
          ))}
        </div>
      )}

      <Tabs defaultValue="card">
        <TabsList className="flex-wrap">
          <TabsTrigger value="card">Health card</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="prescriptions">Prescriptions</TabsTrigger>
          <TabsTrigger value="appointments">Appointments</TabsTrigger>
          <TabsTrigger value="consent">Consent</TabsTrigger>
          <TabsTrigger value="alerts">Notifications</TabsTrigger>
          <TabsTrigger value="assistant">AI assistant</TabsTrigger>
        </TabsList>

        <TabsContent value="card" className="mt-6 grid gap-6 lg:grid-cols-2">
          <HealthCard patient={patient} onRefreshed={() => queryClient.invalidateQueries()} />
          <div className="space-y-6">
            <AiSummaryCard patientId={patient.id} />
            <div className="glass-card space-y-3 p-6">
              <p className="font-semibold">Profile</p>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Allergies</dt>
                  <dd>{patient.allergies.join(", ") || "None recorded"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Chronic conditions</dt>
                  <dd>{patient.chronic_conditions.join(", ") || "None recorded"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Medications</dt>
                  <dd>{patient.current_medications.join(", ") || "None recorded"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Emergency contact</dt>
                  <dd>
                    {patient.emergency_contact_name
                      ? `${patient.emergency_contact_name} · ${patient.emergency_contact_phone ?? ""}`
                      : "Not set"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="reports" className="mt-6">
          <ReportsPanel
            patientId={patient.id}
            reports={data.reports!}
            canUpload
            ownerUserId={user!.id}
          />
        </TabsContent>

        <TabsContent value="timeline" className="mt-6">
          <MedicalTimeline items={timeline} />
        </TabsContent>

        <TabsContent value="prescriptions" className="mt-6 space-y-4">
          {data.prescriptions!.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No prescriptions yet.
            </p>
          )}
          {data.prescriptions!.map((p: any) => (
            <div key={p.id} className="glass-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{p.doctor_name || "Doctor"}</p>
                <Badge variant={p.status === "dispensed" ? "secondary" : "outline"}>{p.status}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {format(new Date(p.created_at), "d MMM yyyy, HH:mm")}
              </p>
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
              {p.notes && <p className="mt-3 text-sm text-muted-foreground">{p.notes}</p>}
            </div>
          ))}
        </TabsContent>

        <TabsContent value="appointments" className="mt-6 space-y-3">
          <BookAppointment patientId={data.patient.id} />
          {data.appointments!.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No appointments scheduled.
            </p>
          )}

          {data.appointments!.map((a: any) => (
            <div key={a.id} className="glass-card flex items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <CalendarDays className="size-5 text-primary" />
                <div>
                  <p className="font-medium">{a.doctor_name || a.department || "Appointment"}</p>
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(a.scheduled_at), "EEEE d MMM yyyy, HH:mm")}
                  </p>
                </div>
              </div>
              <Badge variant="outline">{a.status}</Badge>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="consent" className="mt-6 space-y-3">
          {data.consents!.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No access requests yet.
            </p>
          )}
          {data.consents!.map((c: any) => (
            <div key={c.id} className="glass-card flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{c.requester_name}</p>
                <p className="text-sm text-muted-foreground">
                  {c.purpose} · requested {format(new Date(c.created_at), "d MMM, HH:mm")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    c.status === "approved" ? "secondary" : c.status === "denied" ? "destructive" : "outline"
                  }
                >
                  {c.status}
                </Badge>
                {c.status === "pending" && (
                  <>
                    <Button
                      size="sm"
                      disabled={respond.isPending}
                      onClick={() => respond.mutate({ id: c.id, status: "approved" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={respond.isPending}
                      onClick={() => respond.mutate({ id: c.id, status: "denied" })}
                    >
                      Deny
                    </Button>
                  </>
                )}
                {c.status === "approved" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(c.id)}
                  >
                    Revoke
                  </Button>
                )}

              </div>
            </div>
          ))}
          <ConsentAuditTrail consents={data.consents as any} />
        </TabsContent>

        <TabsContent value="alerts" className="mt-6">
          <NotificationCenter consentActions />
        </TabsContent>

        <TabsContent value="assistant" className="mt-6">
          <AssistantChat patientId={patient.id} />
        </TabsContent>

      </Tabs>
    </AppShell>
  );
}
