import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanLine,
  Upload,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Phase = "idle" | "requesting" | "scanning" | "confirm" | "error";

type ErrorKind = "denied" | "no-camera" | "insecure" | "invalid" | "upload-failed" | "unknown";

const ERROR_COPY: Record<ErrorKind, { title: string; help: string }> = {
  denied: {
    title: "Camera permission blocked",
    help: "Allow camera access for this site in your browser's address bar, or upload a QR image below.",
  },
  "no-camera": {
    title: "No camera found",
    help: "This device has no usable camera. Upload a QR image or paste the patient's MV1 token manually.",
  },
  insecure: {
    title: "Camera needs a secure connection",
    help: "Camera scanning requires HTTPS or localhost. Upload a QR image or paste the token manually.",
  },
  invalid: {
    title: "That code isn't a MediVault card",
    help: "Hold the patient's health card QR steady inside the frame or upload a clearer QR image.",
  },
  "upload-failed": {
    title: "Could not read QR from image",
    help: "Ensure the uploaded image clearly shows a valid MediVault QR code and try again.",
  },
  unknown: {
    title: "Scanning failed",
    help: "Something interrupted the camera. Retry the scan, upload a QR image, or paste the token manually.",
  },
};

function looksLikeToken(value: string) {
  return /^MV1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());
}

export function QrScanner({ onDetected }: { onDetected: (token: string) => void }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorKind, setErrorKind] = useState<ErrorKind>("unknown");
  const [result, setResult] = useState("");

  const scannerId = `mv-qr-reader-${useId().replace(/:/g, "")}`;
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stop = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      /* ignore cleanup errors if already stopped */
    }
  }, []);

  const fail = useCallback(
    async (kind: ErrorKind) => {
      await stop();
      setErrorKind(kind);
      setPhase("error");
    },
    [stop],
  );

  const start = useCallback(async () => {
    await stop();
    setPhase("requesting");

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      await fail(window.isSecureContext === false ? "insecure" : "no-camera");
      return;
    }

    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      // Wait one frame so the Dialog mounts the scanner container div.
      await new Promise((r) => requestAnimationFrame(r));
      const container = document.getElementById(scannerId);
      if (!container) {
        await fail("unknown");
        return;
      }

      const instance = new Html5Qrcode(scannerId, { verbose: false });
      scannerRef.current = instance;

      const onScanSuccess = async (decodedText: string) => {
        const trimmed = decodedText.trim();
        if (!looksLikeToken(trimmed)) {
          await fail("invalid");
          return;
        }
        await stop();
        setResult(trimmed);
        setPhase("confirm");
      };

      const config = { fps: 10, qrbox: { width: 220, height: 220 } };

      try {
        await instance.start({ facingMode: "environment" }, config, onScanSuccess, () => {});
      } catch {
        const cameras = await Html5Qrcode.getCameras();
        if (!cameras.length) {
          await fail("no-camera");
          return;
        }
        await instance.start(cameras[0]!.id, config, onScanSuccess, () => {});
      }

      setPhase("scanning");
    } catch (error) {
      const msg = String((error as Error)?.message ?? error).toLowerCase();
      if (msg.includes("permission") || msg.includes("notallowed") || msg.includes("security")) {
        await fail("denied");
      } else if (msg.includes("notfound") || msg.includes("no camera")) {
        await fail("no-camera");
      } else {
        await fail("unknown");
      }
    }
  }, [fail, scannerId, stop]);

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    await stop();
    setPhase("requesting");

    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const instance = new Html5Qrcode(scannerId, { verbose: false });
      const decoded = await instance.scanFile(file, false);
      instance.clear();
      const trimmed = decoded.trim();
      if (!looksLikeToken(trimmed)) {
        await fail("invalid");
        return;
      }
      setResult(trimmed);
      setPhase("confirm");
    } catch {
      await fail("upload-failed");
    }
  }

  useEffect(() => () => void stop(), [stop]);

  function close() {
    void stop();
    setOpen(false);
    setPhase("idle");
    setResult("");
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setOpen(true);
          void start();
        }}
      >
        <Camera className="mr-2 size-4" aria-hidden="true" /> Scan with camera
      </Button>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Scan the patient's health card</DialogTitle>
            <DialogDescription>
              Point the camera at the MediVault QR or upload a QR image. Nothing is sent until you confirm.
            </DialogDescription>
          </DialogHeader>

          <div
            className="relative overflow-hidden rounded-xl border border-border bg-muted/40"
            aria-live="polite"
            aria-busy={phase === "requesting"}
          >
            <div
              id={scannerId}
              className={`min-h-72 w-full overflow-hidden ${phase === "scanning" ? "" : "hidden"}`}
            />

            {phase === "requesting" && (
              <p className="flex h-72 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Starting scanner…
              </p>
            )}

            {phase === "confirm" && (
              <div className="flex h-72 flex-col items-center justify-center gap-2 px-6 text-center">
                <CheckCircle2 className="size-8 text-emerald-600" aria-hidden="true" />
                <p className="font-semibold">Valid MediVault code detected</p>
                <p className="break-all text-xs text-muted-foreground">{result.slice(0, 60)}…</p>
              </div>
            )}

            {phase === "error" && (
              <div className="flex h-72 flex-col items-center justify-center gap-2 px-8 text-center" role="alert">
                {errorKind === "denied" ? (
                  <CameraOff className="size-8 text-destructive" aria-hidden="true" />
                ) : (
                  <XCircle className="size-8 text-destructive" aria-hidden="true" />
                )}
                <p className="font-semibold">{ERROR_COPY[errorKind].title}</p>
                <p className="text-sm text-muted-foreground">{ERROR_COPY[errorKind].help}</p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-2 size-4" aria-hidden="true" /> Upload QR image
              </Button>
            </div>
            <div className="flex gap-2">
              {(phase === "error" || phase === "confirm") && (
                <Button type="button" variant="outline" onClick={() => void start()}>
                  <RefreshCw className="mr-2 size-4" aria-hidden="true" /> Retry scan
                </Button>
              )}
              {phase === "confirm" && (
                <Button
                  type="button"
                  onClick={() => {
                    onDetected(result);
                    close();
                  }}
                >
                  <ScanLine className="mr-2 size-4" aria-hidden="true" /> Use this code
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
