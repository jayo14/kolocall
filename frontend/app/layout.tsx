import type { Metadata } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" });
const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "KoloCall — Bilingual Voice Collections Agent",
  description: "Autonomous Pidgin/English voice collections for Nigerian freelancers and SMEs",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetBrainsMono.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col text-foreground bg-background">
        {children}
      </body>
    </html>
  );
}
