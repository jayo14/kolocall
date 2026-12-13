import * as React from "react";
import { cn } from "@/lib/utils";

const Button = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<"button"> & {
    variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
    size?: "default" | "sm" | "lg" | "icon";
  }
>(({ className, variant, size, ...props }, ref) => {
  return (
    <button
      ref={ref}
      className={cn(
        "relative inline-flex items-center justify-center gap-1.5 rounded-xl font-medium text-ink ring-offset-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
        {
          "h-11 px-6 text-sm": size === "default",
          "h-9 px-3 text-xs": size === "sm",
          "h-12 px-8 text-lg": size === "lg",
          "h-10 w-10": size === "icon",
        },
        {
          "bg-orange-500 text-ink shadow-sm shadow-orange-500/30 hover:bg-orange-400": variant === "default",
          "bg-crimson-500 text-white hover:bg-crimson-600": variant === "destructive",
          "border border-line bg-white hover:bg-orange-50": variant === "outline",
          "bg-violet-100 text-violet-900 hover:bg-violet-200": variant === "secondary",
          "hover:bg-orange-100": variant === "ghost",
          "text-slate-600 underline-offset-4 hover:underline": variant === "link",
        },
        className
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";

export { Button };