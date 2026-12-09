import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
      <div className="max-w-md text-center space-y-6 p-8 glass-panel rounded-2xl">
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mb-4">
            <span className="text-4xl">📞</span>
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">KoloCall</h1>
        <p className="text-muted-foreground mb-6">
          Autonomous bilingual voice collections agent for Nigerian freelancers
          and small businesses.
        </p>
        <Link
          href="/dashboard"
          className="block bg-emerald-500 hover:bg-emerald-600 text-black font-semibold py-3 px-6 rounded-xl transition-colors"
        >
          Open Merchant Command Center
        </Link>
        <p className="text-xs text-muted-foreground">
          Pre-seeded workspace: Okapi Creative Studio • ₦45,000 Chinedu invoice ready
        </p>
      </div>
    </div>
  );
}
