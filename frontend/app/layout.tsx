import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Onest, Unbounded } from "next/font/google";
import { Toaster } from "sonner";
import { KitScripts } from "@/components/kit-scripts";
import "./globals.css";

const onest = Onest({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-onest" });
const unbounded = Unbounded({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-unbounded" });
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains-mono" });

export const metadata: Metadata = {
  title: "KoloCall: Bilingual voice collections agent for Nigeria",
  description: "Rings overdue customers in English or Pidgin, enforces kobo-exact deposit rules, and updates your ledger live.",
  openGraph: {
    type: "website",
    title: "KoloCall: Bilingual voice collections agent for Nigeria",
    description: "Rings overdue customers in English or Pidgin, enforces kobo-exact rules, and updates your ledger live.",
    images: ["/share.jpg"],
  },
  twitter: {
    card: "summary_large_image",
  },
  other: {
    "site-kind": "software",
    "page-type": "software",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6f8fc",
};

const KIT_ROOT_VARS = `:root {
  --p-bg: #f6f8fc; --p-surface: #ffffff; --p-ink: #0b1f4b; --p-muted: #53648a;
  --p-accent: #a3e635; --p-accent-ink: #0b1f4b; --p-action: #0b1f4b; --p-action-ink: #ffffff;
  --p-inv-bg: #0b1f4b; --p-inv-surface: #12295f; --p-inv-ink: #f6f8fc; --p-inv-muted: #bccae8;
  --p-inv-accent: #a3e635; --p-inv-accent-ink: #0b1f4b; --p-inv-action: #a3e635; --p-inv-action-ink: #0b1f4b;
  --font-display: var(--font-unbounded), "Unbounded", system-ui, sans-serif;
  --font-text: var(--font-onest), "Onest", system-ui, sans-serif;
  --font-mono: var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, monospace;
  --display-weight: 600;
  --display-tracking: -0.02em;
  --display-tracking-xl: -0.02em;
  --ly-scale: 0.86;
  --display-class: arcade;
}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-type="software"
      data-radius="soft"
      data-action="accent"
      data-buttons="solid"
      data-density="regular"
      data-heading-reveal="words"
      data-picture-reveal="fade"
      data-curve="soft"
      data-enter="still"
      data-pictures="soft"
      data-architecture="sideways-chapter"
      data-ar-smooth=""
      data-motion=""
      suppressHydrationWarning
      className={`${onest.variable} ${jetBrainsMono.variable} ${unbounded.variable} h-full antialiased`}
    >
      <head>
        <link rel="stylesheet" href="/assets/system.css" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/backgrounds/backgrounds.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        <link rel="stylesheet" href="/assets/icons/icon.css" />
        <link rel="stylesheet" href="/assets/scene/scene.css" />
        <link rel="stylesheet" href="/assets/architecture/architecture.css" />
        <style dangerouslySetInnerHTML={{ __html: KIT_ROOT_VARS }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(d=>{d.classList.add('m-enter');const done=()=>d.classList.add('m-enter-done'),t=setTimeout(done,1200);addEventListener('DOMContentLoaded',()=>{clearTimeout(t);setTimeout(done,100)},{once:true})})(document.documentElement)`,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(()=>{const d=document.documentElement,touch=matchMedia('(pointer: coarse)').matches;let w=innerWidth,held=false;const read=()=>{const h=innerHeight;d.style.setProperty('--vh100',h+'px');for(const n of [800,720,700])d.classList.toggle('vh-'+n,h<=n)};d.classList.add('vh-js');read();addEventListener('resize',()=>{if(!touch||!held||innerWidth!==w){w=innerWidth;read()}});if(touch)addEventListener('scroll',()=>{held=true},{once:true,passive:true})})()`,
          }}
        />
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/assets/backgrounds/backgrounds.js" />
      </head>
      <body className="min-h-full flex flex-col text-foreground bg-background">
        {children}
        <Toaster position="top-right" richColors closeButton />
        <KitScripts />
      </body>
    </html>
  );
}
