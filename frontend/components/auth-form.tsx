"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Loader2, Mic, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import { api, session, startDemo, type Merchant } from "@/lib/api";

const field =
  "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px] text-ink placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900 focus:border-navy-700";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const signup = mode === "signup";
  const [business, setBusiness] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [deposit, setDeposit] = useState("50");
  const [extension, setExtension] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.get()) router.replace("/dashboard");
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body = signup
        ? { email, password, business_name: business, min_deposit_pct: Number(deposit), max_extension_days: Number(extension) }
        : { email, password };
      const r = await api<{ token: string; merchant: Merchant }>(signup ? "/auth/signup" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      });
      session.set(r.token);
      toast.success(signup ? "Workspace created" : "Welcome back");
      router.replace("/dashboard");
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      toast.error(message);
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      const d = await startDemo();
      session.set(d.token);
      if (d.pair_code) localStorage.setItem("kolocall.pair", d.pair_code);
      toast.success("Demo workspace ready");
      router.replace("/dashboard?demo=1");
    } catch {
      const message = "Demo unavailable. Try signing up instead.";
      setError(message);
      toast.error(message);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-5 hidden lg:block">
          <a href="/" className="inline-flex rounded-lg">
            <Logo />
          </a>
          <h1 className="font-display mt-8 text-3xl font-semibold leading-tight text-ink sm:text-4xl">
            {signup ? "Create your merchant workspace" : "Log in to your ledger"}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            {signup
              ? "Set your deposit floor and extension cap once. Every call stays inside those rules."
              : "Review overdue invoices, adjust kobo guardrails, and ring customers from your browser or paired phone."}
          </p>

          <div className="mt-8 rounded-2xl border border-navy-800 bg-navy-900 p-6 text-white">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-lime-400" />
              <div>
                <p className="text-sm font-semibold">Deterministic kobo guardrails</p>
                <p className="mt-1 text-xs leading-relaxed text-navy-200">
                  The AI extracts offers from Nigerian English or Pidgin. Python validates every naira and date before a promise is accepted. Audio is never stored.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 lg:pl-8">
          <div className="mx-auto w-full max-w-md lg:max-w-none">
            {signup ? (
              <h1 className="lg:hidden mb-6 font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl">
                Create your merchant workspace
              </h1>
            ) : (
              <h1 className="lg:hidden mb-6 font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl">
                Welcome back
              </h1>
            )}
            <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-white p-6 sm:p-8">
              {signup && (
                <Field label="Business name">
                  <input
                    className={field}
                    value={business}
                    onChange={(e) => setBusiness(e.target.value)}
                    placeholder="Okapi Creative Studio"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="organization"
                  />
                </Field>
              )}
              <Field label="Email">
                <input
                  className={field}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@business.ng"
                  required
                  autoComplete="email"
                />
              </Field>
              <Field label="Password" hint={signup ? "At least 8 characters." : undefined}>
                <div className="relative w-full">
                  <input
                    className={`${field} pr-12`}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={signup ? 8 : 1}
                    autoComplete={signup ? "new-password" : "current-password"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-ink transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </Field>

              {signup && (
                <fieldset className="rounded-xl border border-line bg-navy-50 p-4">
                  <legend className="px-1 text-sm font-semibold text-ink">Collection rules</legend>
                  <p className="mb-3 text-xs text-muted-foreground">
                    The agent can never agree to less than this. Editable anytime.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Min deposit (%)">
                      <input
                        className={field}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={100}
                        value={deposit}
                        onChange={(e) => setDeposit(e.target.value)}
                        required
                      />
                    </Field>
                    <Field label="Max extension (days)">
                      <input
                        className={field}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={60}
                        value={extension}
                        onChange={(e) => setExtension(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                </fieldset>
              )}

              {error && (
                <p className="rounded-xl bg-navy-900 px-4 py-3 text-sm text-white" role="alert">
                  {error}
                </p>
              )}

              <button
                disabled={busy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime-400 font-semibold text-ink transition hover:bg-lime-300 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {signup ? "Create a free account" : "Log in"}
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                {signup ? (
                  <>
                    Have an account?{" "}
                    <a href="/login" className="font-semibold text-navy-700 underline">
                      Log in
                    </a>
                  </>
                ) : (
                  <>
                    New to KoloCall?{" "}
                    <a href="/signup" className="font-semibold text-navy-700 underline">
                      Create an account
                    </a>
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={handleDemo}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-navy-50"
              >
                <Mic className="h-3.5 w-3.5" /> Try live demo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
