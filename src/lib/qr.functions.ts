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
    const { data: patient, error } = await context.supabase
      .from("patients")
      .select("id, patient_uid, emergency_mode")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!patient) throw new Error("Create your health profile first.");

    const { randomUUID } = await import("crypto");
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
 * A provider scans a QR token. We verify the signature, then create (or reuse)
 * a pending consent request. No medical data is returned until the patient approves.
 */
export const scanQrToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ token: z.string().min(10).max(2000), purpose: z.string().max(200).default("Consultation") })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { verifyQrToken } = await import("./qr.server");
    const payload = verifyQrToken(data.token);

    const { data: profile } = await context.supabase
      .from("profiles")
      .select("full_name")
      .eq("id", context.userId)
      .maybeSingle();
    const requesterName = profile?.full_name || "A healthcare provider";

    const { data: existing } = await context.supabase
      .from("consents")
      .select("id, status, expires_at")
      .eq("patient_id", payload.pid)
      .eq("requester_id", context.userId)
      .in("status", ["pending", "approved"])
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let consentId = existing?.id ?? null;
    let status = existing?.status ?? "pending";

    let patient: { user_id: string; full_name: string; qr_token: string | null } | null = null;
    const hasServiceKey = Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]);

    if (hasServiceKey) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: adminPatient } = await supabaseAdmin
        .from("patients")
        .select("user_id, full_name, qr_token")
        .eq("id", payload.pid)
        .maybeSingle();
      patient = adminPatient;
      if (patient && patient.qr_token !== data.token.trim()) {
        throw new Error("This QR code has been revoked or superseded. Ask the patient to refresh it.");
      }
    }

    if (!existing) {
      const { data: created, error } = await context.supabase
        .from("consents")
        .insert({
          patient_id: payload.pid,
          requester_id: context.userId,
          requester_name: requesterName,
          purpose: data.purpose,
        })
        .select("id, status")
        .single();
      if (error) throw new Error(error.message);
      consentId = created.id;
      status = created.status;
    }

    if (hasServiceKey) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      if (patient && status === "pending") {
        await supabaseAdmin.from("notifications").insert({
          user_id: patient.user_id,
          title: "Consent requested",
          body: `${requesterName} scanned your health card and is requesting access for: ${data.purpose}.`,
          kind: "consent",
        });
      }

      await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        actor_name: requesterName,
        action: "qr_scanned",
        entity: "patient",
        entity_id: payload.pid,
        meta: { purpose: data.purpose, emergency: payload.emergency },
      });
    }

    return {
      consentId,
      status,
      patientId: payload.pid,
      patientUid: payload.uid,
      patientName: patient?.full_name ?? "Patient",
      emergency: payload.emergency,
    };
  });
