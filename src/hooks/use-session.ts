import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

export type AppRole = "patient" | "doctor" | "hospital" | "laboratory" | "pharmacy" | "admin";

export type SessionState = {
  loading: boolean;
  user: User | null;
  role: AppRole | null;
  fullName: string;
};

export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({
    loading: true,
    user: null,
    role: null,
    fullName: "",
  });

  useEffect(() => {
    let active = true;

    async function load(user: User | null) {
      if (!user) {
        if (active) setState({ loading: false, user: null, role: null, fullName: "" });
        return;
      }
      const [{ data: roleRow }, { data: profile }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user.id).limit(1).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      ]);
      if (!active) return;
      setState({
        loading: false,
        user,
        role: (roleRow?.role as AppRole) ?? "patient",
        fullName: profile?.full_name || user.email || "",
      });
    }

    supabase.auth.getUser().then(({ data }) => load(data.user ?? null));

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        load(session?.user ?? null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}

export const ROLE_HOME: Record<AppRole, string> = {
  patient: "/patient",
  doctor: "/doctor",
  hospital: "/hospital",
  laboratory: "/laboratory",
  pharmacy: "/pharmacy",
  admin: "/admin",
};

export const ROLE_LABEL: Record<AppRole, string> = {
  patient: "Patient",
  doctor: "Doctor",
  hospital: "Hospital",
  laboratory: "Laboratory",
  pharmacy: "Pharmacy",
  admin: "Administrator",
};
