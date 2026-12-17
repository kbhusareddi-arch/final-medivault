import { useMemo } from "react";
import { Activity, FlaskConical, Pill, Stethoscope, FileText } from "lucide-react";
import { format } from "date-fns";

export type TimelineItem = {
  id: string;
  date: string;
  kind: "consultation" | "prescription" | "report" | "lab" | "appointment";
  title: string;
  detail?: string | null;
};

const ICONS = {
  consultation: Stethoscope,
  prescription: Pill,
  report: FileText,
  lab: FlaskConical,
  appointment: Activity,
} as const;

const TONE = {
  consultation: "bg-primary/12 text-primary",
  prescription: "bg-accent/15 text-accent-foreground",
  report: "bg-secondary text-secondary-foreground",
  lab: "bg-success/15 text-success",
  appointment: "bg-warning/20 text-warning-foreground",
} as const;

export function MedicalTimeline({ items }: { items: TimelineItem[] }) {
  const sorted = useMemo(
    () => [...items].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [items],
  );

  if (sorted.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        Nothing on the timeline yet. It builds itself as reports, consultations and prescriptions arrive.
      </p>
    );
  }

  return (
    <ol className="relative space-y-5 border-l border-border pl-6">
      {sorted.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <li key={item.id} className="relative">
            <span
              className={`absolute -left-[2.15rem] flex size-8 items-center justify-center rounded-full ring-4 ring-background ${TONE[item.kind]}`}
            >
              <Icon className="size-4" />
            </span>
            <div className="glass-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{item.title}</p>
                <time className="text-xs text-muted-foreground">
                  {format(new Date(item.date), "d MMM yyyy")}
                </time>
              </div>
              {item.detail && <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
