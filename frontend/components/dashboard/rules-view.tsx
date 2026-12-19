"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@/components/ui/slider";
import { inr, type Policy } from "@/lib/api";
import { ResponsibleAIBanner } from "./responsible-ai-banner";

interface RulesProps {
  policy: Policy;
  example: number;
  onChange: (patch: Partial<Policy>) => void;
  onCommit: (patch: Partial<Policy>) => void;
}

const RULES = [
  { key: "min_deposit_pct", title: "Smallest first payment", help: "How much of the debt must they pay today?", max: 100, step: 5, show: (v: number) => `${v}%` },
  { key: "max_extension_days", title: "Longest wait for the rest", help: "How many days can they take to finish paying?", max: 30, step: 1, show: (v: number) => `${v} ${v === 1 ? "day" : "days"}` },
] as const;

export function RulesView({ policy, example, onChange, onCommit }: RulesProps) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      {RULES.map(({ key, title, help, max, step, show }) => (
        <Card key={key}>
          <CardHeader>
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{help}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="num text-4xl font-semibold">{show(policy[key])}</p>
            <Slider value={[policy[key]]} max={max} step={step} onValueChange={([v]) => onChange({ [key]: v })} onValueCommit={([v]) => onCommit({ [key]: v })} className="h-8">
              <SliderTrack className="h-3 bg-secondary"><SliderRange className="bg-primary" /></SliderTrack>
              <SliderThumb aria-label={title} className="size-7 border-4 border-card bg-sidebar ring-0" />
            </Slider>
          </CardContent>
        </Card>
      ))}
      <p className="rounded-2xl bg-secondary p-4 text-sm leading-relaxed">
        <strong>For example:</strong> if someone owes {inr(example)}, KoloCall will only agree if they pay at least{" "}
        <strong className="num">{inr(example * policy.min_deposit_pct / 100)}</strong> today and the rest within{" "}
        <strong>{policy.max_extension_days} days</strong>. Changes are saved for your next call.
      </p>
      <ResponsibleAIBanner />
    </div>
  );
}
