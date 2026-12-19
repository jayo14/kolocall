"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { session, startDemo } from "@/lib/api";
import { cn } from "@/lib/utils";

// Sample figures. The replies are the agent's real fixed wording (backend/app/policy.py).
const SAMPLES = [
  {
    button: "Pays enough",
    said: "I fit drop 25,000 today, then balance on Friday.",
    reply: "No wahala at all, Chinedu. ₦25,000 today dey okay, then ₦20,000 balance on Friday.",
    result: "Deal agreed. Your list shows Chinedu as Promised.",
  },
  {
    button: "Offers too little",
    said: "Abeg make I pay 10k.",
    reply: "I understand, Chinedu, but I no fit accept ₦10,000 as deposit. The minimum na ₦22,500, that's 50% of the ₦45,000. Abeg, you fit do am today?",
    result: "Not accepted. After three offers below your rule, the call comes to you.",
  },
  {
    button: "Has a complaint",
    said: "Delivery delayed, I no go pay like that.",
    reply: "I hear you, Chinedu, sorry for the wahala. I no fit change anything for this call, so I go pass am give your business make dem check am and reach you. Thank you.",
    result: "Passed to you. KoloCall does not argue.",
  },
];

const STEPS = [
  ["Add who owes you", "Type the customer’s name, phone number, what they bought and how much is left."],
  ["Set your lowest deal", "Choose the smallest part payment you will take today, and how many days they get for the rest."],
  ["Tap Call", "KoloCall talks with them, and you watch the words appear while they speak."],
];

const PROMISES = [
  ["It says it is a machine", "The first sentence tells the customer the call is automated and written down."],
  ["No threats, no shame", "Words about police, arrest, jail or embarrassing someone are blocked before they are spoken."],
  ["The customer can leave", "Saying “stop” or “human” ends the call and passes it to you."],
  ["No invented numbers", "An amount or date only counts if the customer actually said it."],
  ["Audio is not saved", "Recordings are not kept after they are turned into text."],
];

const QUESTIONS = [
  ["Which languages does it speak?", "Nigerian English and Pidgin. Yorùbá, Hausa and Igbo are new: the customer can pick one on the call screen."],
  ["Does it ring a normal phone line?", "Not yet. The customer opens KoloCall in their phone’s browser and goes online, then your call rings there. You pair the phone by scanning a QR code or typing a six-letter code."],
  ["What if they do not pay on the date?", "Your dashboard lists them under Follow up today, with a reminder message ready to send on WhatsApp."],
  ["Does KoloCall take the money?", "No. When a deal is agreed it writes a WhatsApp message with the amounts and date, ready for you to send."],
  ["Can I stop a call myself?", "Yes. Tap End call on your dashboard at any time. The customer can also hang up."],
  ["Can I try it without signing up?", "Yes. The demo opens a practice account with four sample customers."],
];

const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

function Section({ id, title, intro, children, className }: { id?: string; title: string; intro?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("scroll-mt-16 py-16 sm:py-24", className)}>
      <div className="mx-auto w-full max-w-6xl px-5">
        <h2 className="font-display max-w-2xl text-2xl leading-tight font-semibold text-balance sm:text-4xl">{title}</h2>
        {intro && <p className="mt-4 max-w-xl text-lg text-pretty opacity-80">{intro}</p>}
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

function Bubble({ who, mine, children }: { who: string; mine?: boolean; children: ReactNode }) {
  return (
    <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-navy-900", mine ? "ml-auto rounded-br-md bg-navy-100" : "rounded-bl-md bg-white ring-1 ring-line")}>
      <p className="text-xs font-semibold text-muted-foreground">{who}</p>
      <p className="mt-1 leading-relaxed">{children}</p>
    </div>
  );
}

function TryAnswer() {
  const [i, setI] = useState(0);
  const s = SAMPLES[i];
  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <div className="flex flex-wrap content-start gap-2 lg:flex-col" role="group" aria-label="Choose what the customer says">
        {SAMPLES.map((x, n) => (
          <Button key={x.button} variant={n === i ? "default" : "outline"} aria-pressed={n === i} onClick={() => setI(n)} className="lg:justify-start">
            {x.button}
          </Button>
        ))}
      </div>
      <div aria-live="polite" className="space-y-3 rounded-3xl bg-background p-4 ring-1 ring-line sm:p-6">
        <Bubble who="Chinedu owes ₦45,000" mine>{s.said}</Bubble>
        <Bubble who="KoloCall">{s.reply}</Bubble>
        <p className="pt-2 font-semibold">{s.result}</p>
      </div>
    </div>
  );
}

function RuleTry() {
  const [pct, setPct] = useState(50);
  const [days, setDays] = useState(5);
  const lowest = (45000 * pct) / 100;
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <div className="space-y-8">
        <label className="block">
          <span className="flex justify-between gap-4 font-semibold"><span>Smallest payment today</span><span className="num">{pct}%</span></span>
          <input type="range" min={10} max={100} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="mt-3 h-8 w-full accent-navy-700" />
        </label>
        <label className="block">
          <span className="flex justify-between gap-4 font-semibold"><span>Days to pay the rest</span><span className="num">{days}</span></span>
          <input type="range" min={1} max={30} value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-3 h-8 w-full accent-navy-700" />
        </label>
      </div>
      <p className="font-display text-2xl leading-snug font-semibold sm:text-3xl" aria-live="polite">
        On a ₦45,000 debt, KoloCall takes <span className="whitespace-nowrap rounded-lg bg-primary px-2">{naira(lowest)}</span> or more today
        {lowest < 45000 ? `, with the rest inside ${days} ${days === 1 ? "day" : "days"}.` : "."}
      </p>
    </div>
  );
}

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSignedIn(Boolean(session.get()));
  }, []);

  const primaryHref = signedIn ? "/dashboard" : "/signup";
  const primaryLabel = signedIn ? "Open dashboard" : "Create a free account";

  const handleDemo = async () => {
    setDemoError(null);
    setDemoBusy(true);
    try {
      const d = await startDemo();
      session.set(d.token);
      if (d.pair_code) localStorage.setItem("kolocall.pair", d.pair_code);
      window.location.href = "/dashboard?demo=1";
    } catch {
      setDemoError("The demo is still waking up. Please try again in a minute.");
      setDemoBusy(false);
    }
  };

  const actions = (onLime: boolean) => (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button size="lg" variant={onLime ? "destructive" : "default"} onClick={handleDemo} disabled={demoBusy}>{demoBusy ? "Starting the demo…" : "Try the demo"}</Button>
        <Button asChild size="lg" variant="outline" className="text-navy-900"><Link href={primaryHref}>{primaryLabel}</Link></Button>
      </div>
      {demoError && <p role="alert" className="mt-3 text-sm font-medium">{demoError}</p>}
    </div>
  );

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-line bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Link href="/" aria-label="KoloCall home"><Logo /></Link>
          <nav aria-label="Main" className="hidden gap-8 font-medium md:flex">
            <a href="#how" className="hover:underline">How it works</a>
            <a href="#rules" className="hover:underline">Your rules</a>
            <a href="#safety" className="hover:underline">Safety</a>
            <a href="#questions" className="hover:underline">Questions</a>
          </nav>
          <Button asChild variant={signedIn ? "default" : "outline"}>
            <Link href={signedIn ? "/dashboard" : "/login"}>{signedIn ? "Dashboard" : "Log in"}</Link>
          </Button>
        </div>
      </header>

      <main id="main">
        <section className="py-12 sm:py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h1 className="font-display text-4xl leading-[1.1] font-bold text-balance sm:text-5xl lg:text-6xl">Ask for your money without the wahala</h1>
              <p className="mt-6 mb-8 max-w-md text-lg text-pretty">KoloCall calls customers who owe you, talks in English or Pidgin, and only agrees to deals you allow.</p>
              {actions(false)}
            </div>
            <figure className="rounded-[2rem] bg-navy-900 p-4 sm:p-6">
              <figcaption className="mb-4 flex justify-between gap-3 text-sm text-navy-100"><span>Sample call with Chinedu</span><span className="num">₦45,000 owed</span></figcaption>
              <div className="space-y-3">
                <Bubble who="KoloCall">Chinedu, how much can you pay today?</Bubble>
                <Bubble who="Chinedu" mine>{SAMPLES[0].said}</Bubble>
                <Bubble who="KoloCall">{SAMPLES[0].reply}</Bubble>
              </div>
              <p className="mt-4 rounded-2xl bg-primary px-4 py-3 text-center font-semibold text-navy-900">Deal agreed: ₦25,000 today, ₦20,000 on Friday</p>
            </figure>
          </div>
        </section>

        <Section id="how" title="Three things to do, then it calls" className="border-y border-line bg-white">
          <ol className="divide-y divide-line border-y border-line">
            {STEPS.map(([title, text]) => (
              <li key={title} className="grid gap-2 py-6 md:grid-cols-[1fr_1.4fr] md:gap-10">
                <h3 className="text-xl font-semibold">{title}</h3>
                <p className="max-w-lg text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="See how it answers" intro="Pick what the customer says.">
          <TryAnswer />
        </Section>

        <Section id="rules" title="You set the lowest deal" intro="Move the sliders. The agent cannot talk its way past them." className="border-y border-line bg-white">
          <RuleTry />
        </Section>

        <section className="py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-2xl leading-tight font-semibold text-balance sm:text-4xl">Then send it on WhatsApp</h2>
              <p className="mt-4 max-w-md text-lg text-pretty opacity-80">Once a deal is agreed, the message is written for you. Read it, then send it.</p>
            </div>
          <div className="w-full max-w-md lg:justify-self-end rounded-3xl rounded-bl-md bg-success p-6 leading-relaxed text-success-foreground">
            <p>Hello Chinedu, thank you for speaking with KoloCall.</p>
            <ul className="my-4 space-y-1 font-semibold">
              <li>Deposit today: ₦25,000</li>
              <li>Balance: ₦20,000 by Friday</li>
            </ul>
            <p>After you pay, please send your payment receipt here. Thank you!</p>
          </div>
          </div>
        </section>

        <Section id="safety" title="Firm about money, polite to people" className="bg-navy-900 text-white">
          <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
            {PROMISES.map(([title, text]) => (
              <div key={title}>
                <dt className="text-lg font-semibold text-lime-300">{title}</dt>
                <dd className="mt-1 max-w-md text-navy-100">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="questions" title="Questions people ask">
          <div className="max-w-3xl divide-y divide-line border-y border-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <Plus className="size-5 shrink-0 transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden />
                </summary>
                <p className="max-w-2xl pb-5 text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </Section>

        <Section title="Try a call yourself" intro="Play the customer on your own screen. No sign-up needed for the demo." className="bg-primary">
          {actions(true)}
        </Section>
      </main>

      <footer className="bg-background">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
            <Link href="/signup">Create account</Link>
            <Link href="/login">Log in</Link>
            <Link href="/call">Answer a call on this phone</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
