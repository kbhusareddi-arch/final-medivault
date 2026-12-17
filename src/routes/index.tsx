import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ShieldCheck,
  QrCode,
  Sparkles,
  Activity,
  Pill,
  FlaskConical,
  Building2,
  Stethoscope,
  ScanLine,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const TITLE = "MediVault AI — One QR. Complete Health History. Smarter Care.";
const DESCRIPTION =
  "One QR. Complete Health History. Smarter Care. MediVault AI stores your complete medical history behind an encrypted QR code with consent-first access and AI clinical insights.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: QrCode,
    title: "Encrypted health QR",
    body: "Your QR carries only a signed token, patient UUID and expiry — never a single line of medical data.",
  },
  {
    icon: ShieldCheck,
    title: "Consent before access",
    body: "A scan creates a request. Records unlock only after you approve, and access expires automatically.",
  },
  {
    icon: Sparkles,
    title: "AI report analysis",
    body: "Upload a blood report, ECG or scan. AI extracts the values and files structured findings for you.",
  },
  {
    icon: Activity,
    title: "Automatic timeline",
    body: "Consultations, prescriptions, lab reports and treatments assemble into one chronological history.",
  },
  {
    icon: Pill,
    title: "Drug & allergy checks",
    body: "Every prescription is screened against your allergies, conditions and current medicines.",
  },
  {
    icon: FileCheck2,
    title: "Paperless everywhere",
    body: "Labs upload results, pharmacies receive e-prescriptions, hospitals track it all in one place.",
  },
];

const ROLES = [
  { icon: Activity, label: "Patients", body: "Health card, reports, consent, AI assistant." },
  { icon: Stethoscope, label: "Doctors", body: "Scan, review history, prescribe safely." },
  { icon: Building2, label: "Hospitals", body: "Doctors, patients, appointments, analytics." },
  { icon: FlaskConical, label: "Laboratories", body: "Test requests in, reports out." },
  { icon: Pill, label: "Pharmacies", body: "Verified e-prescriptions and dispensing." },
  { icon: ShieldCheck, label: "Administrators", body: "Users, institutions and audit logs." },
];

const STEPS = [
  { icon: QrCode, title: "Patient shares QR", body: "A signed, expiring code from the digital health card." },
  { icon: ScanLine, title: "Provider scans", body: "The signature is verified server-side. No data yet." },
  { icon: ShieldCheck, title: "Patient approves", body: "A consent request lands instantly on their device." },
  { icon: Sparkles, title: "Records + AI open", body: "History, AI summary and safety alerts in one view." },
];

function Landing() {
  return (
    <div className="mesh-bg min-h-screen">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-2">
          <Logo variant="mark" className="h-10 w-10" />
          <span className="text-lg font-bold tracking-tight">
            Medi<span className="gradient-text">Vault</span>
          </span>
        </div>
        <Button asChild>
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <Badge variant="secondary" className="mb-5 gap-1.5">
            <ShieldCheck className="size-3.5" /> Consent-first health records
          </Badge>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-6xl">
            Your entire medical history in{" "}
            <span className="gradient-text">one encrypted QR code</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            MediVault replaces the paper file. Patients carry a signed digital health card, doctors
            scan and request consent, and AI turns raw reports into summaries, timelines and
            drug-safety alerts.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link to="/auth">
                Create your health card <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/auth">I'm a healthcare provider</Link>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            One QR. Complete Health History. Smarter Care.
          </p>
        </div>

        <div className="relative flex justify-center">
          <div className="glass-card shadow-glow animate-float p-8">
            <Logo className="h-64 w-full" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold tracking-tight">How a visit works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {STEPS.map((step, i) => (
            <div key={step.title} className="glass-card p-6">
              <div className="flex items-center justify-between">
                <span className="gradient-brand flex size-10 items-center justify-center rounded-xl">
                  <step.icon className="size-5 text-primary-foreground" />
                </span>
                <span className="text-3xl font-bold text-muted-foreground/30">0{i + 1}</span>
              </div>
              <p className="mt-4 font-semibold">{step.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold tracking-tight">Built for real clinical workflows</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="glass-card p-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-secondary">
                <feature.icon className="size-5 text-secondary-foreground" />
              </span>
              <p className="mt-4 font-semibold">{feature.title}</p>
              <p className="mt-1.5 text-sm text-muted-foreground">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold tracking-tight">One platform, six dashboards</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((role) => (
            <div key={role.label} className="glass-card flex items-start gap-4 p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                <role.icon className="size-5 text-primary" />
              </span>
              <div>
                <p className="font-semibold">{role.label}</p>
                <p className="text-sm text-muted-foreground">{role.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-24">
        <div className="glass-card gradient-brand flex flex-wrap items-center justify-between gap-6 p-10 text-primary-foreground">
          <div>
            <h2 className="text-3xl font-bold">Ready to go paperless?</h2>
            <p className="mt-2 max-w-lg opacity-90">
              Create your digital health card in under two minutes and carry your records everywhere.
            </p>
          </div>
          <Button size="lg" variant="secondary" asChild>
            <Link to="/auth">Get started free</Link>
          </Button>
        </div>
      </section>

      <footer className="border-t border-border/60 py-8 text-center text-sm text-muted-foreground">
        MediVault AI · One QR. Complete Health History. Smarter Care.
      </footer>
    </div>
  );
}
