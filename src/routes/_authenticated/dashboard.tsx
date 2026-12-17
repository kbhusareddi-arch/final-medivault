import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSession, ROLE_HOME } from "@/hooks/use-session";
import { Logo } from "@/components/brand/Logo";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardRedirect,
});

function DashboardRedirect() {
  const { loading, role } = useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && role) navigate({ to: ROLE_HOME[role], replace: true });
  }, [loading, role, navigate]);

  return (
    <div className="mesh-bg flex min-h-screen flex-col items-center justify-center gap-4">
      <Logo variant="mark" className="h-14 w-14 animate-float" />
      <p className="text-sm text-muted-foreground">Opening your dashboard…</p>
    </div>
  );
}
