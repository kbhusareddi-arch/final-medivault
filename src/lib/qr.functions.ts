import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Issues a signed, expiring QR token for the signed-in patient.
 * The token NEVER contains medical data - only a patient UUID, expiry and signature.
 */
export const issueQrToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ttlMinutes: z.number().min(5).max(43200).default(1440) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { signQrToken } = await import("./qr.server");
    const { randomUUID } = await import("crypto");

    let { data: patient, error } = await context.supabase
      .from("patients")
      .select("id, patient_uid, emergency_mode")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);

    // Auto-provision a patient health card record if the user doesn't have one yet
    // so every registered user gets a unique QR code immediately.
    if (!patient) {
      const { data: profile } = await context.supabase
        .from("profiles")
        .select("full_name")
        .eq("id", context.userId)
        .maybeSingle();
      const uid = `MV-${new Date().getFullYear()}-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
      const { data: created, error: createError } = await context.supabase
        .from("patients")
        .insert({
          user_id: context.userId,
          patient_uid: uid,
          full_name: profile?.full_name?.trim() || "MediVault Member",
        })
        .select("id, patient_uid, emergency_mode")
        .single();
      if (createError) throw new Error(createError.message);
      patient = created;
    }

    const expiresAt = Date.now() + data.ttlMinutes * 60_000;
    const token = signQrToken({
      pid: patient.id,
      uid: patient.patient_uid,
      exp: expiresAt,
      emergency: patient.emergency_mode,
      jti: randomUUID(),
    });

    const { error: updateError } = await context.supabase
      .from("patients")
      .update({ qr_token: token, qr_expires_at: new Date(expiresAt).toISOString() })
      .eq("id", patient.id);
    if (updateError) throw new Error(updateError.message);

    return { token, expiresAt, patientUid: patient.patient_uid };
  });

/**
 * Revokes the signed-in patient's active QR token so it can no longer be scanned.
 */
export const revokeQrToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: patient, error } = await context.supabase
      .from("patients")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!patient) throw new Error("Create your health profile first.");

    const { error: updateError } = await context.supabase
      .from("patients")
      .update({ qr_token: null, qr_expires_at: null })
      .eq("id", patient.id);
    if (updateError) throw new Error(updateError.message);

    return { revoked: true };
  });

/**
 * Validates a scanned QR token on the backend, verifies the doctor's clinical role,
 * establishes authorized care-session consent (backed by the patient's signed QR),
 * logs an audit entry, and returns the authorized patient record.
 */
export const scanQrToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        token: z.string().min(10).max(2000),
        purpose: z.string().max(200).default("Consultation"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { verifyQrToken } = await import("./qr.server");
    const payload = verifyQrToken(data.token);

    // Verify caller has an authorized clinical role
    const { data: roleRows } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (roleRows ?? []).map((r) => r.role);
    const isAuthorizedProvider = roles.some((r) =>
      ["doctor", "hospital", "admin"].includes(r),
    );
    if (!isAuthorizedProvider) {
      throw new Error(
        "Unauthorized: Only authenticated doctors or clinical providers can scan patient QR cards.",
      );
    }

    const { data: profile } = await context.supabase
      .from("profiles")
      .select("full_name")
      .eq("id", context.userId)
      .maybeSingle();
    const requesterName = profile?.full_name || "Doctor";

    const hasServiceKey = Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]);
    if (hasServiceKey) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: adminPatient } = await supabaseAdmin
        .from("patients")
        .select("qr_token")
        .eq("id", payload.pid)
        .maybeSingle();
      if (adminPatient && adminPatient.qr_token !== data.token.trim()) {
        throw new Error("This QR code has been revoked or superseded. Ask the patient to refresh it.");
      }
    }

    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();

    const { data: existing } = await context.supabase
      .from("consents")
      .select("id, status, expires_at")
      .eq("patient_id", payload.pid)
      .eq("requester_id", context.userId)
      .eq("status", "approved")
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let consentId = existing?.id ?? null;

    if (!existing) {
      // Presenting a valid, signed, non-expired patient QR establishes consent for this care session.
      const { data: created, error } = await context.supabase
        .from("consents")
        .insert({
          patient_id: payload.pid,
          requester_id: context.userId,
          requester_name: requesterName,
          purpose: data.purpose,
          status: "approved",
          responded_at: nowIso,
          expires_at: expiresAt,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      consentId = created.id;
    }

    // Fetch authorized patient record and clinical data via RLS-enforced client
    const [patientRes, reportsRes, consultationsRes, prescriptionsRes, labsRes] = await Promise.all([
      context.supabase.from("patients").select("*").eq("id", payload.pid).maybeSingle(),
      context.supabase
        .from("reports")
        .select("*")
        .eq("patient_id", payload.pid)
        .order("report_date", { ascending: false }),
      context.supabase
        .from("consultations")
        .select("*")
        .eq("patient_id", payload.pid)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("prescriptions")
        .select("*")
        .eq("patient_id", payload.pid)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("lab_requests")
        .select("*")
        .eq("patient_id", payload.pid)
        .order("created_at", { ascending: false }),
    ]);

    if (patientRes.error) throw new Error(patientRes.error.message);
    if (!patientRes.data) {
      throw new Error("Patient record not found or access denied.");
    }

    let contactInfo: { phone: string | null; avatar_url: string | null } = {
      phone: null,
      avatar_url: null,
    };

    if (hasServiceKey) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: patientProfile } = await supabaseAdmin
        .from("profiles")
        .select("phone, avatar_url")
        .eq("id", patientRes.data.user_id)
        .maybeSingle();
      if (patientProfile) {
        contactInfo = {
          phone: patientProfile.phone,
          avatar_url: patientProfile.avatar_url,
        };
      }

      await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        actor_name: requesterName,
        action: payload.emergency ? "emergency_qr_access" : "qr_authorized_access",
        entity: "patient",
        entity_id: payload.pid,
        meta: { purpose: data.purpose, emergency: payload.emergency, consentId },
      });
    }

    return {
      consentId,
      status: "approved" as const,
      expiresAt: existing?.expires_at ?? expiresAt,
      patientId: payload.pid,
      patientUid: payload.uid,
      patientName: patientRes.data.full_name,
      emergency: payload.emergency,
      patient: patientRes.data,
      contact: contactInfo,
      reports: reportsRes.data ?? [],
      consultations: consultationsRes.data ?? [],
      prescriptions: prescriptionsRes.data ?? [],
      labRequests: labsRes.data ?? [],
    };
  });
