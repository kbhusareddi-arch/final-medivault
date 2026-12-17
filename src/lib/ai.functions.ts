import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateText, Output } from "ai";
import { z } from "zod";

const MODEL = "google/gemini-3.6-flash";

async function gateway() {
  const { createLovableAiGatewayProvider, requireGatewayKey } = await import("./ai-gateway.server");
  return createLovableAiGatewayProvider(requireGatewayKey());
}

function friendlyAiError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("429")) throw new Error("AI is busy right now. Please try again in a moment.");
  if (message.includes("402")) throw new Error("AI credits are exhausted. Add credits to keep using AI features.");
  throw new Error(message);
}

/** Reads a patient's full record (only if you own it or hold approved consent). */
async function loadRecord(supabase: any, patientId: string) {
  const [patient, reports, consultations, prescriptions, labs] = await Promise.all([
    supabase.from("patients").select("*").eq("id", patientId).maybeSingle(),
    supabase
      .from("reports")
      .select("title, category, report_date, ai_summary, ai_findings")
      .eq("patient_id", patientId)
      .order("report_date", { ascending: false })
      .limit(30),
    supabase
      .from("consultations")
      .select("doctor_name, symptoms, diagnosis, advice, follow_up_date, created_at")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("prescriptions")
      .select("doctor_name, medicines, notes, status, created_at")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("lab_requests")
      .select("tests, status, created_at")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (!patient.data) throw new Error("You don't have access to this patient's record.");
  return {
    patient: patient.data,
    reports: reports.data ?? [],
    consultations: consultations.data ?? [],
    prescriptions: prescriptions.data ?? [],
    labs: labs.data ?? [],
  };
}

/** AI Medical Report Analysis - OCR + structuring of an uploaded report. */
export const analyzeReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        reportId: z.string().uuid(),
        fileBase64: z.string().min(10).max(14_000_000),
        mediaType: z.string().min(3).max(100),
        title: z.string().max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    try {
      const provider = await gateway();
      const { output } = await generateText({
        model: provider(MODEL),
        output: Output.object({
          schema: z.object({
            summary: z.string(),
            reportType: z.string(),
            findings: z.array(z.object({ label: z.string(), value: z.string(), status: z.string() })),
            abnormal: z.array(z.string()),
            recommendations: z.array(z.string()),
          }),
        }),
        messages: [
          {
            role: "system",
            content:
              "You are a clinical documentation assistant. Extract text from the medical report and structure it. Use status values of normal, high, low, or unknown. Never invent values that are not visible. Keep the summary under 120 words and doctor-friendly.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: `Extract and structure this medical report titled "${data.title}".` },
              { type: "file", data: data.fileBase64, mediaType: data.mediaType },
            ],
          },
        ],
      });

      await context.supabase
        .from("reports")
        .update({ ai_summary: output.summary, ai_findings: output, status: "analyzed" })
        .eq("id", data.reportId);

      return output;
    } catch (error) {
      friendlyAiError(error);
    }
  });

/** AI Health Summary - doctor-friendly overview of the whole record. */
export const generateHealthSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ patientId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      const record = await loadRecord(context.supabase, data.patientId);
      const provider = await gateway();
      const { output } = await generateText({
        model: provider(MODEL),
        output: Output.object({
          schema: z.object({
            overview: z.string(),
            keyConditions: z.array(z.string()),
            allergies: z.array(z.string()),
            activeMedications: z.array(z.string()),
            recentFindings: z.array(z.string()),
            watchOuts: z.array(z.string()),
          }),
        }),
        system:
          "You are a clinical summarisation assistant writing for a doctor who has 60 seconds to review a patient. Be precise, factual, and never invent data. If a section has no data, return an empty array.",
        prompt: `Summarise this patient record as structured JSON.\n\n${JSON.stringify(record).slice(0, 60_000)}`,
      });
      return output;
    } catch (error) {
      friendlyAiError(error);
    }
  });

/** Drug interaction and allergy checker. */
export const checkDrugSafety = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        patientId: z.string().uuid(),
        medicines: z.array(z.string().min(1).max(200)).min(1).max(25),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    try {
      const record = await loadRecord(context.supabase, data.patientId);
      const provider = await gateway();
      const { output } = await generateText({
        model: provider(MODEL),
        output: Output.object({
          schema: z.object({
            overallRisk: z.enum(["low", "moderate", "high"]),
            interactions: z.array(
              z.object({ drugs: z.array(z.string()), severity: z.string(), note: z.string() }),
            ),
            allergyConflicts: z.array(
              z.object({ medicine: z.string(), allergy: z.string(), note: z.string() }),
            ),
            conditionCautions: z.array(z.object({ medicine: z.string(), note: z.string() })),
            safeToProceed: z.boolean(),
          }),
        }),
        system:
          "You are a clinical pharmacology decision-support assistant. Flag real, well-documented interactions only. This is decision support, not a prescription. Be conservative but do not invent interactions.",
        prompt: `Patient allergies: ${JSON.stringify(record.patient.allergies)}
Chronic conditions: ${JSON.stringify(record.patient.chronic_conditions)}
Current medications: ${JSON.stringify(record.patient.current_medications)}
Newly prescribed medicines: ${JSON.stringify(data.medicines)}

Check for drug-drug interactions, allergy conflicts and condition-based cautions.`,
      });
      return output;
    } catch (error) {
      friendlyAiError(error);
    }
  });

/** AI chat assistant grounded in the patient's own record. */
export const askAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        patientId: z.string().uuid(),
        messages: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
          .min(1)
          .max(40),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    try {
      const record = await loadRecord(context.supabase, data.patientId);
      const provider = await gateway();
      const { text } = await generateText({
        model: provider(MODEL),
        system: `You are MediVault's health assistant. Answer using ONLY the patient record below. Be warm, clear and use plain language with short markdown sections. Never diagnose or change treatment - always recommend confirming with their doctor. If the record does not contain the answer, say so.

PATIENT RECORD:
${JSON.stringify(record).slice(0, 60_000)}`,
        messages: data.messages,
      });
      return { reply: text };
    } catch (error) {
      friendlyAiError(error);
    }
  });
