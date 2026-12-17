import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { QRCodeCanvas } from "qrcode.react";
import {
  AlertCircle,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Share2,
  ShieldCheck,
  Siren,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { issueQrToken } from "@/lib/qr.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Patient = {
  id: string;
  patient_uid: string;
  full_name: string;
  blood_group: string | null;
  dob: string | null;
  gender: string | null;
  emergency_mode: boolean;
  qr_token: string | null;
  qr_expires_at: string | null;
};

export function HealthCard({ patient, onRefreshed }: { patient: Patient; onRefreshed: () => void }) {
  const qrContainerRef = useRef<HTMLDivElement>(null);
  const autoIssuedForRef = useRef<string | null>(null);
  const issue = useServerFn(issueQrToken);

  const mutation = useMutation({
    mutationFn: () => issue({ data: { ttlMinutes: 1440 } }),
    onSuccess: () => {
      onRefreshed();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const token = mutation.data?.token ?? patient.qr_token;
  const expiresAt = mutation.data?.expiresAt
    ? new Date(mutation.data.expiresAt)
    : patient.qr_expires_at
      ? new Date(patient.qr_expires_at)
      : null;
  const expired = !token || !expiresAt || expiresAt.getTime() < Date.now();

  // Auto-generate a signed QR token on first load if missing or expired so it is visible immediately.
  useEffect(() => {
    if (!expired) return;
    if (autoIssuedForRef.current === patient.id || mutation.isPending) return;
    autoIssuedForRef.current = patient.id;
    mutation.mutate();
  }, [expired, patient.id, mutation]);

  function getQrDataUrl(): string | null {
    const canvas = qrContainerRef.current?.querySelector("canvas");
    if (!canvas) return null;
    return canvas.toDataURL("image/png");
  }

  function handleDownload() {
    const dataUrl = getQrDataUrl();
    if (!dataUrl) {
      toast.error("QR code is not ready yet.");
      return;
    }
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `medivault-${patient.patient_uid}.png`;
    link.click();
    toast.success("QR code downloaded.");
  }

  function handlePrint() {
    const dataUrl = getQrDataUrl();
    if (!dataUrl) {
      toast.error("QR code is not ready yet.");
      return;
    }
    const printWindow = window.open("", "_blank", "width=480,height=640");
    if (!printWindow) {
      toast.error("Allow pop-ups to print your health card.");
      return;
    }
    printWindow.document.write(`<!doctype html>
<html>
  <head>
    <title>MediVault Smart Health Card — ${patient.patient_uid}</title>
    <style>
      body { font-family: system-ui, sans-serif; display: flex; justify-content: center; padding: 32px; background: #fff; color: #0f172a; }
      .card { border: 2px solid #10b981; border-radius: 16px; padding: 24px; max-width: 360px; width: 100%; text-align: center; }
      .brand { font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #059669; font-weight: 700; }
      h1 { font-size: 20px; margin: 8px 0 4px; }
      .uid { font-family: monospace; font-size: 14px; color: #475569; margin-bottom: 16px; }
      img { width: 220px; height: 220px; border: 1px solid #d1fae5; border-radius: 12px; padding: 8px; }
      .meta { margin-top: 16px; font-size: 13px; color: #334155; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="brand">MediVault Smart Health Card</div>
      <h1>${patient.full_name}</h1>
      <div class="uid">${patient.patient_uid}</div>
      <img src="${dataUrl}" alt="MediVault QR" />
      <div class="meta">Blood Group: <strong>${patient.blood_group || "—"}</strong></div>
    </div>
    <script>window.onload = () => { window.print(); };</script>
  </body>
</html>`);
    printWindow.document.close();
  }

  async function handleShare() {
    if (!token) {
      toast.error("QR code is not ready yet.");
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({
          title: `MediVault Health Card — ${patient.full_name}`,
          text: `Patient ID: ${patient.patient_uid}\nSigned QR Token: ${token}`,
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(token);
    toast.success("Signed QR token copied to clipboard.");
  }

  return (
    <section className="overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-white text-slate-900 shadow-sm dark:bg-card dark:text-card-foreground">
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-5 text-white">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-100">
              Smart Health QR Card
            </p>
            <p className="mt-1 text-xl font-bold">{patient.full_name}</p>
            <p className="font-mono text-sm text-emerald-50">{patient.patient_uid}</p>
          </div>
          <ShieldCheck className="size-8 shrink-0 text-emerald-100" />
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <span>
            <span className="text-emerald-100">Blood</span>{" "}
            <strong className="font-semibold">{patient.blood_group || "—"}</strong>
          </span>
          <span>
            <span className="text-emerald-100">DOB</span>{" "}
            {patient.dob ? format(new Date(patient.dob), "d MMM yyyy") : "—"}
          </span>
          <span>
            <span className="text-emerald-100">Gender</span> {patient.gender || "—"}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-center gap-4 bg-white p-6 text-slate-900">
        <div
          ref={qrContainerRef}
          className="flex min-h-56 min-w-56 items-center justify-center rounded-2xl border-2 border-emerald-500/30 bg-white p-3 shadow-xs"
        >
          {mutation.isPending && !token ? (
            <div className="flex flex-col items-center gap-2 text-sm text-slate-500">
              <Loader2 className="size-6 animate-spin text-emerald-600" />
              <span>Generating secure QR…</span>
            </div>
          ) : mutation.isError && !token ? (
            <div className="flex max-w-48 flex-col items-center gap-2 text-center text-xs text-destructive">
              <AlertCircle className="size-6" />
              <span>{mutation.error.message}</span>
            </div>
          ) : token ? (
            <QRCodeCanvas
              value={token}
              size={208}
              level="M"
              includeMargin
              bgColor="#ffffff"
              fgColor="#0f172a"
              aria-label={`Encrypted MediVault QR code for ${patient.full_name}`}
            />
          ) : (
            <div className="text-center text-sm text-slate-500">No QR code issued yet</div>
          )}
        </div>

        <div className="text-center">
          <p className="text-sm font-semibold text-slate-900">{patient.full_name}</p>
          <p className="font-mono text-xs text-slate-600">
            ID: {patient.patient_uid} · Blood: {patient.blood_group || "—"}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {patient.emergency_mode && (
            <Badge variant="destructive" className="gap-1">
              <Siren className="size-3" /> Emergency mode
            </Badge>
          )}
          <Badge
            variant={expired ? "destructive" : "secondary"}
            className={!expired ? "bg-emerald-50 text-emerald-800 border-emerald-200" : ""}
          >
            {expired
              ? "Expired — refresh to share"
              : `Valid until ${format(expiresAt!, "d MMM, HH:mm")}`}
          </Badge>
        </div>

        <p className="max-w-sm text-center text-xs text-slate-500">
          This code carries only a signed patient token and expiry — never your medical records. A
          provider who scans it still needs your approval.
        </p>

        <div className="flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              mutation.mutate(undefined, {
                onSuccess: () => toast.success("A fresh, signed QR code was issued (valid 24 hours)."),
              });
            }}
            disabled={mutation.isPending}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <RefreshCw className={`mr-2 size-4 ${mutation.isPending ? "animate-spin" : ""}`} />
            {mutation.isPending ? "Issuing…" : token ? "Refresh QR" : "Generate QR"}
          </Button>
          {token && (
            <>
              <Button variant="outline" onClick={handleDownload}>
                <Download className="mr-2 size-4" /> Download QR
              </Button>
              <Button variant="outline" onClick={handlePrint}>
                <Printer className="mr-2 size-4" /> Print QR
              </Button>
              <Button variant="outline" onClick={handleShare}>
                <Share2 className="mr-2 size-4" /> Share QR
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
