import { format } from "date-fns";
import { Clock, ShieldCheck, ShieldX, Undo2, UserPlus, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export type ConsentRow = {
  id: string;
  requester_name: string;
  purpose: string;
  status: string;
  created_at: string;
  responded_at: string | null;
  expires_at: string;
};

type Event = {
  key: string;
  at: string;
  label: string;
  provider: string;
  purpose: string;
  tone: "neutral" | "good" | "bad" | "warn";
  icon: typeof ShieldCheck;
};

function buildEvents(consents: ConsentRow[]): Event[] {
  const events: Event[] = [];

  for (const c of consents) {
    events.push({
      key: `${c.id}-requested`,
      at: c.created_at,
      label: "Access requested",
      provider: c.requester_name,
      purpose: c.purpose,
      tone: "neutral",
      icon: UserPlus,
    });

    if (c.responded_at && c.status === "approved") {
      events.push({
        key: `${c.id}-approved`,
        at: c.responded_at,
        label: "Access approved",
        provider: c.requester_name,
        purpose: `${c.purpose} · valid until ${format(new Date(c.expires_at), "d MMM, HH:mm")}`,
        tone: "good",
        icon: ShieldCheck,
      });
    }
    if (c.responded_at && c.status === "denied") {
      events.push({
        key: `${c.id}-denied`,
        at: c.responded_at,
        label: "Access denied",
        provider: c.requester_name,
        purpose: c.purpose,
        tone: "bad",
        icon: ShieldX,
      });
    }
    if (c.responded_at && c.status === "revoked") {
      events.push({
        key: `${c.id}-revoked`,
        at: c.responded_at,
        label: "Access revoked",
        provider: c.requester_name,
        purpose: c.purpose,
        tone: "bad",
        icon: Undo2,
      });
    }
    if (c.status === "approved" && new Date(c.expires_at).getTime() < Date.now()) {
      events.push({
        key: `${c.id}-expired`,
        at: c.expires_at,
        label: "Access window expired",
        provider: c.requester_name,
        purpose: c.purpose,
        tone: "warn",
        icon: Clock,
      });
    }
  }

  return events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

const TONE: Record<Event["tone"], string> = {
  neutral: "text-muted-foreground",
  good: "text-success",
  bad: "text-destructive",
  warn: "text-warning",
};

export function ConsentAuditTrail({ consents }: { consents: ConsentRow[] }) {
  const events = buildEvents(consents);

  return (
    <section className="glass-card p-6" aria-label="Consent audit history">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <History className="size-4" aria-hidden="true" /> Consent audit history
        </p>
        <Badge variant="outline">{events.length} events</Badge>
      </div>

      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Nothing here yet — every request, approval, denial, revoke and expiry will be logged.
        </p>
      ) : (
        <ol className="relative space-y-4 border-l border-border pl-6">
          {events.map((event) => {
            const Icon = event.icon;
            return (
              <li key={event.key} className="relative">
                <span className="absolute -left-[1.9rem] flex size-6 items-center justify-center rounded-full border border-border bg-background">
                  <Icon className={`size-3.5 ${TONE[event.tone]}`} aria-hidden="true" />
                </span>
                <p className="text-sm font-medium">
                  {event.label} · <span className="text-muted-foreground">{event.provider}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {event.purpose} · {format(new Date(event.at), "d MMM yyyy, HH:mm")}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
