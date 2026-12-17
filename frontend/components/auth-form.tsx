"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Mic } from "lucide-react";
import { Logo } from "@/components/logo";
import { api, session, type Merchant } from "@/lib/api";
import { startDemo } from "@/lib/api";

const field = "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px] outline-none placeholder:text-slate-500 focus:border-navy-700 focus:ring-2 focus:ring-navy-700/20";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-600">{hint}</span>}
    </label>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const signup = mode === "signup";
  const [business, setBusiness] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deposit, setDeposit] = useState("50");
  const [extension, setExtension] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (session.get()) router.replace("/dashboard"); }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      const body = signup
        ? { email, password, business_name: business, min_deposit_pct: Number(deposit), max_extension_days: Number(extension) }
        : { email, password };
      const r = await api<{ token: string; merchant: Merchant }>(signup ? "/auth/signup" : "/auth/login", { method: "POST", body: JSON.stringify(body) });
      session.set(r.token);
      router.replace("/dashboard");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    try {
      const d = await startDemo();
      session.set(d.token);
      if (d.pair_code) localStorage.setItem("kolocall.pair", d.pair_code);
      router.replace("/dashboard?demo=1");
    } catch (e) {
      setError("Demo unavailable. Try signing up instead.");
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-8 self-start"><Logo /></Link>
      <h1 className="font-display text-4xl font-semibold leading-tight">{signup ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-2 text-slate-700">{signup ? "Set up your business and your collection rules in a minute." : "Log in to your command center."}</p>

      <form onSubmit={submit} className="mt-8 space-y-4 rounded-[2rem] border border-line bg-white p-6 shadow-sm shadow-navy-900/5">
        {signup && <Field label="Business name"><input className={field} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="Okapi Creative Studio" required minLength={2} maxLength={80} autoComplete="organization" /></Field>}
        <Field label="Email"><input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.ng" required autoComplete="email" /></Field>
        <Field label="Password" hint={signup ? "At least 8 characters." : undefined}><input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={signup ? 8 : 1} autoComplete={signup ? "new-password" : "current-password"} /></Field>
        {signup && (
          <fieldset className="rounded-2xl bg-navy-50 p-4">
            <legend className="px-1 text-sm font-medium">Your collection rules</legend>
            <p className="mb-3 text-xs text-slate-700">The agent can never agree to less than this. You can change it any time.</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum deposit (%)"><input className={field} type="number" inputMode="numeric" min={0} max={100} value={deposit} onChange={(e) => setDeposit(e.target.value)} required /></Field>
              <Field label="Max extension (days)"><input className={field} type="number" inputMode="numeric" min={0} max={60} value={extension} onChange={(e) => setExtension(e.target.value)} required /></Field>
            </div>
          </fieldset>
        )}
        {error && <p className="rounded-xl bg-navy-900 px-4 py-3 text-sm text-white" role="alert">{error}</p>}
        <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-lime-400 font-semibold text-ink transition hover:bg-lime-300 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{signup ? "Create account" : "Log in"}{!busy && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-700">
        {signup ? <>Already have an account? <Link href="/login" className="font-semibold text-navy-700 underline">Log in</Link></> : <>New to KoloCall? <Link href="/signup" className="font-semibold text-navy-700 underline">Create an account</Link></>}
      </p>
      <button onClick={handleDemo} className="mt-4 flex items-center justify-center gap-2 rounded-full border border-line bg-white px-6 py-3 text-sm font-medium transition hover:bg-navy-50">
        <Mic className="h-3.5 w-3.5" /> Try Live Demo (No Signup)
      </button>
    </div>
  );
}
