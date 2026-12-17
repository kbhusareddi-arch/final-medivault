import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Patient approves or denies a pending consent request.
 * Notifies the requesting provider and writes an audit entry.
 */
export const respondToConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        consentId: z.string().uuid(),
        decision: z.enum(["approved", "denied"]),
        hours: z.number().min(1).max(168).default(24),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: consent, error: readError } = await context.supabase
      .from("consents")
      .select("id, patient_id, requester_id, requester_name, purpose, status")
      .eq("id", data.consentId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!consent) throw new Error("That access request no longer exists.");

    const expiresAt = new Date(Date.now() + data.hours * 3_600_000).toISOString();
    const { error } = await context.supabase
      .from("consents")
      .update({
        status: data.decision,
        responded_at: new Date().toISOString(),
        ...(data.decision === "approved" ? { expires_at: expiresAt } : {}),
      })
      .eq("id", consent.id);
    if (error) throw new Error(error.message);

    const { data: patient } = await context.supabase
      .from("patients")
      .select("full_name, patient_uid")
      .eq("id", consent.patient_id)
      .maybeSingle();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("notifications").insert({
      user_id: consent.requester_id,
      title: data.decision === "approved" ? "Access approved" : "Access denied",
      body:
        data.decision === "approved"
          ? `${patient?.full_name ?? "The patient"} (${patient?.patient_uid ?? ""}) approved your request for: ${consent.purpose}. Access expires in ${data.hours}h.`
          : `${patient?.full_name ?? "The patient"} declined your request for: ${consent.purpose}.`,
      kind: "consent",
    });

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      actor_name: patient?.full_name ?? "Patient",
      action: data.decision === "approved" ? "consent_approved" : "consent_denied",
      entity: "consent",
      entity_id: consent.id,
      meta: { requester: consent.requester_name, purpose: consent.purpose },
    });

    return { status: data.decision, expiresAt };
  });

/** Patient revokes an already-approved consent immediately. */
export const revokeConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ consentId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("consents")
      .update({ status: "revoked", responded_at: new Date().toISOString() })
      .eq("id", data.consentId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Marks an approved consent as expired once its access window has elapsed.
 * Callable by the requesting provider or the owning patient; the server
 * re-checks the expiry itself so clients cannot force an early expiry.
 */
export const expireConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ consentId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: consent, error: readError } = await context.supabase
      .from("consents")
      .select("id, patient_id, requester_id, requester_name, purpose, status, expires_at")
      .eq("id", data.consentId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!consent) throw new Error("That access request no longer exists.");
    if (consent.status !== "approved") return { expired: consent.status === "expired" };
    if (new Date(consent.expires_at).getTime() > Date.now()) {
      return { expired: false, expiresAt: consent.expires_at };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("consents")
      .update({ status: "expired" })
      .eq("id", consent.id)
      .eq("status", "approved");
    if (error) throw new Error(error.message);

    const { data: patient } = await context.supabase
      .from("patients")
      .select("user_id, full_name, patient_uid")
      .eq("id", consent.patient_id)
      .maybeSingle();

    await supabaseAdmin.from("notifications").insert([
      {
        user_id: consent.requester_id,
        title: "Access window expired",
        body: `Your approved access to ${patient?.full_name ?? "the patient"} (${patient?.patient_uid ?? ""}) has ended. Ask the patient to re-approve.`,
        kind: "access",
      },
      ...(patient?.user_id
        ? [
            {
              user_id: patient.user_id,
              title: "Access expired",
              body: `${consent.requester_name || "A provider"} can no longer view your record — the approved window has ended.`,
              kind: "access",
            },
          ]
        : []),
    ]);

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      actor_name: patient?.full_name ?? "System",
      action: "consent_expired",
      entity: "consent",
      entity_id: consent.id,
      meta: { requester: consent.requester_name, purpose: consent.purpose },
    });

    return { expired: true };
  });
