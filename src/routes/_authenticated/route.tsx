import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getActivePortal } from "@/lib/portal";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      const portal = location.pathname.startsWith("/patient")
        ? "patient"
        : location.pathname.startsWith("/doctor")
          ? "doctor"
          : getActivePortal();
      throw redirect({
        to: "/auth",
        ...(portal !== "default" ? { search: { portal } } : {}),
      });
    }
    return { user: data.user };
  },
  component: () => <Outlet />,
});
