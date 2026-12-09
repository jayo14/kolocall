import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
      <Card className="max-w-md p-8 text-center">
        <CardHeader className="flex flex-col items-center justify-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mb-2">
            <span className="text-4xl">📞</span>
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">Kolo<span className="text-emerald-400">Call</span></CardTitle>
          <CardDescription className="text-muted-foreground mb-4">
            Autonomous bilingual voice collections agent for Nigerian freelancers and small businesses.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Link
            href="/dashboard"
            className="block bg-emerald-500 hover:bg-emerald-600 text-black font-semibold py-3 px-6 rounded-xl transition-colors"
          >
            Open Merchant Command Center
          </Link>
          <p className="text-xs text-muted-foreground">
            Pre-seeded workspace: Okapi Creative Studio • ₦45,000 Chinedu invoice ready
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
