import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { AlertCircle, Eye, EyeOff, Loader2, RotateCw } from "lucide-react";


import { supabase } from "@/integrations/supabase/client";
import { getActivePortal } from "@/lib/portal";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TITLE = "Sign in — MediVault";
const DESCRIPTION =
  "Sign in or create your MediVault account to access your encrypted digital health card and medical records.";

export const Route = createFileRoute("/auth")({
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
  component: AuthPage,
});

const ROLES = [
  { value: "patient", label: "Patient" },
  { value: "doctor", label: "Doctor" },
  { value: "hospital", label: "Hospital" },
  { value: "laboratory", label: "Laboratory" },
  { value: "pharmacy", label: "Pharmacy" },
];

const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(100),
  email: z.string().trim().email("Enter a valid email").max(255),
  phone: z.string().trim().min(6, "Enter a valid mobile number").max(20),
  password: z.string().min(8, "Use at least 8 characters").max(72),
  role: z.string(),
});

function friendlyAuthError(message: string) {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials"))
    return "That email and password don't match. Check for typos and try again.";
  if (m.includes("email not confirmed"))
    return "Your email isn't confirmed yet. Open the confirmation link we sent you, then sign in.";
  if (m.includes("rate limit") || m.includes("too many"))
    return "Too many attempts. Please wait a minute before trying again.";
  if (m.includes("network") || m.includes("fetch"))
    return "We couldn't reach the server. Check your connection and retry.";
  if (m.includes("already")) return "That email is already registered — sign in instead.";
  return message;
}

function AuthPage() {
  const navigate = useNavigate();
  const activePortal = getActivePortal();
  const defaultRole = activePortal === "doctor" ? "doctor" : "patient";
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [signInError, setSignInError] = useState<string | null>(null);
  const [signUpError, setSignUpError] = useState<string | null>(null);
  const [signUpField, setSignUpField] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);

  const signInAlertRef = useRef<HTMLDivElement>(null);
  const signUpAlertRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  /** Moves focus to the message so screen readers and keyboards land on the fix. */
  function focusError(target: React.RefObject<HTMLElement | null>) {
    requestAnimationFrame(() => target.current?.focus());
  }

  async function runSignIn(emailValue: string, passwordValue: string) {
    const trimmed = emailValue.trim();
    if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
      setSignInError("Enter a valid email address to continue.");
      focusError(signInAlertRef);
      requestAnimationFrame(() => emailRef.current?.focus());
      return;
    }
    if (!passwordValue) {
      setSignInError("Enter your password to continue.");
      focusError(signInAlertRef);
      requestAnimationFrame(() => passwordRef.current?.focus());
      return;
    }
    setLoading(true);
    setSignInError(null);

    const { error } = await supabase.auth.signInWithPassword({
      email: emailValue.trim(),
      password: passwordValue,
    });
    setLoading(false);
    if (error) {
      setAttempts((a) => a + 1);
      setSignInError(friendlyAuthError(error.message));
      focusError(signInAlertRef);
      return;
    }
    setAttempts(0);
    toast.success("Signed in. Setting up your workspace…");
    navigate({ to: "/dashboard", replace: true });
  }

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSignIn(email, password);
  }

  async function signUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const parsed = signUpSchema.safeParse({
      fullName: form.get("fullName"),
      email: form.get("email"),
      phone: form.get("phone"),
      password: form.get("password"),
      role: form.get("role") || "patient",
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const field = String(issue.path[0] ?? "");
      setSignUpField(field);
      setSignUpError(issue.message);
      focusError(signUpAlertRef);
      const input = formEl.querySelector<HTMLInputElement>(`[name="${field}"]`);
      input?.focus();
      return;
    }
    setLoading(true);
    setSignUpError(null);
    setSignUpField(null);
    const { error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          full_name: parsed.data.fullName,
          phone: parsed.data.phone,
          role: parsed.data.role,
        },
      },
    });
    if (error) {
      setLoading(false);
      setSignUpError(friendlyAuthError(error.message));
      focusError(signUpAlertRef);
      return;
    }
    // Keep the flow explicit: account created, then the user signs in.
    await supabase.auth.signOut();
    setLoading(false);
    setEmail(parsed.data.email);
    setPassword("");

    setTab("signin");
    setSignInError(null);
    toast.success("Account created successfully. Sign in to continue.");
    requestAnimationFrame(() => emailRef.current?.focus());
  }

  async function googleSignIn() {
    setSignInError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) {
      setSignInError("Google sign-in failed. Please try again.");
      focusError(signInAlertRef);
    }
  }

  return (
    <main className="mesh-bg flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <Link to="/" className="mb-6 flex items-center gap-2">
        <Logo variant="mark" className="h-11 w-11" />
        <span className="text-xl font-bold tracking-tight">
          Medi<span className="gradient-text">Vault</span>
        </span>
      </Link>

      <div className="glass-card w-full max-w-md p-6">
        <h1 className="sr-only">Sign in to MediVault</h1>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Sign in</TabsTrigger>
            <TabsTrigger value="signup">Create account</TabsTrigger>
          </TabsList>

          <TabsContent value="signin" className="mt-5">
            {signInError && (
              <div
                ref={signInAlertRef}
                tabIndex={-1}
                id="signin-error"
                role="alert"
                aria-live="assertive"
                className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive outline-none focus-visible:ring-2 focus-visible:ring-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="space-y-2">
                  <p>{signInError}</p>
                  {attempts >= 2 && (
                    <p className="text-xs opacity-80">
                      Still stuck? Make sure you created the account first, or reset your password.
                    </p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loading || !email || !password}
                    onClick={() => runSignIn(email, password)}
                  >
                    <RotateCw className="mr-2 size-3.5" aria-hidden="true" /> Retry
                  </Button>
                </div>
              </div>
            )}
            <form className="space-y-4" onSubmit={signIn} noValidate aria-busy={loading}>
              <div className="space-y-1.5">
                <Label htmlFor="si-email">Email</Label>
                <Input
                  id="si-email"
                  ref={emailRef}
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={255}
                  disabled={loading}
                  aria-invalid={Boolean(signInError)}
                  aria-describedby={signInError ? "signin-error" : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSignInError(null);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="si-password">Password</Label>
                <div className="relative">
                  <Input
                    id="si-password"
                    ref={passwordRef}

                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    maxLength={72}
                    disabled={loading}
                    aria-invalid={Boolean(signInError)}
                    aria-describedby={signInError ? "signin-error" : undefined}
                    className="pr-12"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setSignInError(null);
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 size-8 -translate-y-1/2 text-muted-foreground"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
                {loading ? "Signing in…" : "Sign in"}
              </Button>
              <p aria-live="polite" className="sr-only">
                {loading ? "Signing in, please wait." : ""}
              </p>
            </form>
          </TabsContent>

          <TabsContent value="signup" className="mt-5">
            {signUpError && (
              <div
                ref={signUpAlertRef}
                tabIndex={-1}
                id="signup-error"
                role="alert"
                aria-live="assertive"
                className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive outline-none focus-visible:ring-2 focus-visible:ring-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>{signUpError}</p>
              </div>
            )}
            <form
              className="space-y-4"
              onSubmit={signUp}
              noValidate
              aria-busy={loading}
              onChange={() => {
                setSignUpError(null);
                setSignUpField(null);
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="su-name">Full name</Label>
                <Input
                  id="su-name"
                  name="fullName"
                  required
                  autoComplete="name"
                  maxLength={100}
                  aria-invalid={signUpField === "fullName"}
                  aria-describedby={signUpError ? "signup-error" : undefined}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="su-phone">Mobile number</Label>
                  <Input
                    id="su-phone"
                    name="phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    maxLength={20}
                    placeholder="+91…"
                    aria-invalid={signUpField === "phone"}
                    aria-describedby={signUpError ? "signup-error" : undefined}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="su-role">I am a</Label>
                  <Select name="role" defaultValue={defaultRole}>
                    <SelectTrigger id="su-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((role) => (
                        <SelectItem key={role.value} value={role.value}>
                          {role.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="su-email">Email</Label>
                <Input
                  id="su-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={255}
                  aria-invalid={signUpField === "email"}
                  aria-describedby={signUpError ? "signup-error" : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="su-password">Password</Label>
                <Input
                  id="su-password"
                  name="password"
                  type="password"
                  required
                  autoComplete="new-password"
                  maxLength={72}
                  aria-invalid={signUpField === "password"}
                  aria-describedby="su-password-hint"
                />
                <p id="su-password-hint" className="text-xs text-muted-foreground">
                  At least 8 characters.
                </p>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
                {loading ? "Creating account…" : "Create account"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" aria-hidden="true" /> or{" "}
          <span className="h-px flex-1 bg-border" aria-hidden="true" />
        </div>

        <Button variant="outline" className="w-full" onClick={googleSignIn} disabled={loading}>
          Continue with Google
        </Button>
      </div>

      <p className="mt-6 max-w-md text-center text-xs text-muted-foreground">
        Records are encrypted at rest and never shared without your explicit consent.
      </p>
    </main>
  );
}

