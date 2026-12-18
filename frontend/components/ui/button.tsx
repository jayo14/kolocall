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
        "relative inline-flex items-center justify-center gap-1.5 rounded-xl font-medium text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900 disabled:pointer-events-none disabled:opacity-50",
        {
          "h-11 px-6 text-sm": size === "default",
          "h-9 px-3 text-xs": size === "sm",
          "h-12 px-8 text-lg": size === "lg",
          "h-10 w-10": size === "icon",
        },
        {
          "bg-lime-400 text-ink shadow-sm shadow-lime-500/30 hover:bg-lime-300": variant === "default",
          "bg-navy-800 text-white hover:bg-navy-900": variant === "destructive",
          "border border-line bg-white hover:bg-navy-50": variant === "outline",
          "bg-navy-100 text-navy-900 hover:bg-navy-200": variant === "secondary",
          "hover:bg-lime-100": variant === "ghost",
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