export type PortalScope = "patient" | "doctor" | "default";

/**
 * Determines the active portal scope from build/runtime env, port, query param, or route path.
 * Ensures Patient and Doctor portals never share or overwrite each other's auth session.
 */
export function getActivePortal(): PortalScope {
  const envPortal = import.meta.env["VITE_PORTAL_MODE"];
  if (envPortal === "patient" || envPortal === "doctor") {
    return envPortal;
  }

  if (typeof window === "undefined") {
    return "default";
  }

  const { port, pathname, search } = window.location;
  const params = new URLSearchParams(search);
  const queryPortal = params.get("portal");
  if (queryPortal === "patient" || queryPortal === "doctor") {
    return queryPortal;
  }

  if (port === "5173") return "patient";
  if (port === "5174") return "doctor";

  if (pathname.startsWith("/patient")) return "patient";
  if (pathname.startsWith("/doctor")) return "doctor";

  return "default";
}

export function getPortalStorageKey(baseKey: string): string {
  const portal = getActivePortal();
  return portal === "default" ? baseKey : `medivault:${portal}:${baseKey}`;
}

export function getPortalAuthPath(): string {
  const portal = getActivePortal();
  return portal === "default" ? "/auth" : `/auth?portal=${portal}`;
}
