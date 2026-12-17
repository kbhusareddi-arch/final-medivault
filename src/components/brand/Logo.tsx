import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import fullLogo from "@/assets/medivault-logo.jpg";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  variant = "full",
}: {
  className?: string;
  variant?: "full" | "mark";
}) {
  const [src, setSrc] = useState(variant === "mark" ? "/favicon.png" : fullLogo);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-600",
          className,
        )}
        aria-label="MediVault AI"
      >
        <ShieldCheck className="size-6" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt="MediVault AI — One QR. Complete Health History. Smarter Care."
      onError={() => {
        if (src !== "/favicon.png") {
          setSrc("/favicon.png");
        } else {
          setFailed(true);
        }
      }}
      className={cn(
        "object-contain",
        variant === "full" ? "rounded-xl" : "",
        className,
      )}
    />
  );
}
