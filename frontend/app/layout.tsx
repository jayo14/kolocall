import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Onest, Unbounded } from "next/font/google";
import { Toaster } from "sonner";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${onest.variable} ${jetBrainsMono.variable} ${unbounded.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(d=>{d.classList.add('m-enter');const done=()=>d.classList.add('m-enter-done'),t=setTimeout(done,1200);addEventListener('DOMContentLoaded',()=>{clearTimeout(t);setTimeout(done,100)},{once:true})})(document.documentElement)`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col text-foreground bg-background">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
