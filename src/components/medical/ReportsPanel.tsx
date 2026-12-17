import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Sparkles, Upload, Trash2, Eye, ExternalLink, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { analyzeReport } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type Report = {
  id: string;
  title: string;
  category: string;
  report_date: string;
  file_path: string | null;
  file_name: string | null;
  ai_summary: string | null;
  ai_findings: any;
  status: string;
};

const CATEGORIES = ["Blood report", "ECG", "X-Ray", "MRI", "CT Scan", "Prescription", "Other"];

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Short-lived signed URL — files stay private in storage. */
async function signedUrlFor(path: string, seconds = 300) {
  const { data, error } = await supabase.storage.from("medical-reports").createSignedUrl(path, seconds);
  if (error || !data) throw new Error("You don't have access to this file, or it has been removed.");
  return data.signedUrl;
}

function isImage(report: Report) {
  return /\.(png|jpe?g|webp|gif|heic|bmp)$/i.test(report.file_name ?? report.file_path ?? "");
}

function ReportPreview({ report, onClose }: { report: Report | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  if (report && report.file_path && loadedFor !== report.id) {
    setLoadedFor(report.id);
    setUrl(null);
    setError(null);
    signedUrlFor(report.file_path)
      .then(setUrl)
      .catch((e: Error) => setError(e.message));
  }

  return (
    <Dialog
      open={Boolean(report)}
      onOpenChange={(open) => {
        if (!open) {
          setUrl(null);
          setLoadedFor(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{report?.title}</DialogTitle>
          <DialogDescription>
            {report?.category}
            {report?.report_date ? ` · ${format(new Date(report.report_date), "d MMM yyyy")}` : ""} · secure,
            expiring link
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-[24rem] overflow-hidden rounded-xl border border-border bg-muted/40">
          {error && <p className="p-8 text-center text-sm text-destructive">{error}</p>}
          {!error && !url && (
            <div className="flex h-96 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" /> Preparing a secure preview…
            </div>
          )}
          {url && report && isImage(report) && (
            <img src={url} alt={`Preview of ${report.title}`} className="max-h-[70vh] w-full object-contain" />
          )}
          {url && report && !isImage(report) && (
            <iframe src={url} title={`Preview of ${report.title}`} className="h-[70vh] w-full" />
          )}
        </div>

        {url && (
          <div className="flex justify-end">
            <Button variant="outline" size="sm" asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 size-3.5" /> Open in a new tab
              </a>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ReportsPanel({
  patientId,
  reports,
  canUpload,
  ownerUserId,
  canAnalyze = canUpload,
}: {
  patientId: string;
  reports: Report[];
  canUpload: boolean;
  ownerUserId: string;
  canAnalyze?: boolean;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]!);
  const [preview, setPreview] = useState<Report | null>(null);
  const analyze = useServerFn(analyzeReport);

  /** Tells the record owner (and the acting user) that AI extraction finished. */
  async function notifyExtraction(reportTitle: string) {
    const { data: auth } = await supabase.auth.getUser();
    const recipients = new Set([ownerUserId, auth.user?.id].filter(Boolean) as string[]);
    await supabase.from("notifications").insert(
      [...recipients].map((user_id) => ({
        user_id,
        title: "AI extraction complete",
        body: `Structured insights are ready for "${reportTitle}".`,
        kind: "ai",
      })),
    );
  }



  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 10 * 1024 * 1024) throw new Error("Files must be under 10 MB.");
      const path = `${ownerUserId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error: uploadError } = await supabase.storage
        .from("medical-reports")
        .upload(path, file);
      if (uploadError) throw new Error(uploadError.message);

      const { data: report, error } = await supabase
        .from("reports")
        .insert({
          patient_id: patientId,
          title: title.trim() || file.name,
          category,
          file_path: path,
          file_name: file.name,
          status: "analysing",
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);

      const base64 = await toBase64(file);
      try {
        await analyze({
          data: {
            reportId: report.id,
            fileBase64: base64,
            mediaType: file.type || "application/pdf",
            title: title.trim() || file.name,
          },
        });
      } catch (aiError) {
        await supabase.from("reports").update({ status: "ready" }).eq("id", report.id);
        throw aiError;
      }
    },
    onSuccess: async (_data, file) => {
      toast.success("Report uploaded and analysed by AI.");
      await notifyExtraction(title.trim() || file.name);
      setTitle("");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => {
      toast.error(error.message);
      queryClient.invalidateQueries();
    },
  });

  /** Re-runs multimodal extraction on a stored file (used when a report has no AI insights yet). */
  const extract = useMutation({
    mutationFn: async (report: Report) => {
      if (!report.file_path) throw new Error("This report has no file attached.");
      const url = await signedUrlFor(report.file_path, 120);
      const blob = await (await fetch(url)).blob();
      const base64 = await toBase64(blob);
      await analyze({
        data: {
          reportId: report.id,
          fileBase64: base64,
          mediaType: blob.type || "application/pdf",
          title: report.title,
        },
      });
    },
    onSuccess: async (_data, report) => {
      toast.success("AI insights extracted.");
      await notifyExtraction(report.title);
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });


  return (
    <div className="space-y-5">
      {canUpload && (
        <div className="glass-card space-y-3 p-5">
          <p className="font-semibold">Upload a medical report</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]">
            <Input
              value={title}
              maxLength={120}
              aria-label="Report title"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Report title (e.g. CBC — City Lab)"
            />
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger aria-label="Report category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => fileRef.current?.click()} disabled={upload.isPending}>
              <Upload className="mr-2 size-4" />
              {upload.isPending ? "Analysing…" : "Choose file"}
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          <p className="text-xs text-muted-foreground">
            PDF or image, up to 10 MB. AI reads the report and files the findings automatically.
          </p>
        </div>
      )}

      {reports.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No reports yet.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {reports.map((report) => (
          <article key={report.id} className="glass-card space-y-3 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-9 items-center justify-center rounded-xl bg-secondary">
                  <FileText className="size-4" />
                </span>
                <div>
                  <p className="font-semibold leading-tight">{report.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {report.category} · {format(new Date(report.report_date), "d MMM yyyy")}
                  </p>
                </div>
              </div>
              <Badge variant={report.status === "analyzed" ? "secondary" : "outline"}>
                {report.status === "analyzed" ? "AI analysed" : report.status}
              </Badge>
            </div>

            {report.ai_summary && (
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Sparkles className="size-3" /> AI summary
                </p>
                <p className="mt-1 text-sm leading-relaxed">{report.ai_summary}</p>
              </div>
            )}

            {Array.isArray(report.ai_findings?.findings) && report.ai_findings.findings.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {report.ai_findings.findings.slice(0, 8).map((f: any, i: number) => (
                  <Badge
                    key={i}
                    variant={f.status === "normal" ? "outline" : "destructive"}
                    className="font-normal"
                  >
                    {f.label}: {f.value}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {report.file_path && (
                <Button variant="outline" size="sm" onClick={() => setPreview(report)}>
                  <Eye className="mr-2 size-3.5" /> Preview
                </Button>
              )}
              {canAnalyze && report.file_path && !report.ai_summary && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={extract.isPending}
                  onClick={() => extract.mutate(report)}
                >
                  {extract.isPending ? (
                    <Loader2 className="mr-2 size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="mr-2 size-3.5" />
                  )}
                  Extract insights
                </Button>
              )}
              {canUpload && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await supabase.from("reports").delete().eq("id", report.id);
                    queryClient.invalidateQueries();
                  }}
                >
                  <Trash2 className="mr-2 size-3.5" /> Delete
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>

      <ReportPreview report={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
