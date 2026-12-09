import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { classNames, mergeProps } from "@radix-ui/primitive";
import { cn } from "@/lib/utils";

const Button = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<"button"> & {
    variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
    size?: "default" | "sm" | "lg" | "icon";
    asChild?: boolean;
  }
>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      ref={ref}
      className={cn(
        "relative items-center justify-center rounded-xl text-slate-100 ring-offset-background transition-colors hover:bg-slate-800/50 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
        {
          "h-11 px-6 text-sm": size === "default",
          "h-9 px-3 text-xs": size === "sm",
          "h-12 px-8 text-lg": size === "lg",
          "h-10 w-10": size === "icon",
        },
        {
          "bg-emerald-500 text-black hover:bg-emerald-400": variant === "default",
          "bg-crimson-500 text-black hover:bg-crimson-400": variant === "destructive",
          "border border-white/10 hover:bg-white/5": variant === "outline",
          "bg-slate-800/50 hover:bg-slate-800": variant === "secondary",
          "hover:bg-slate-800/50 hover:text-slate-100": variant === "ghost",
          "text-slate-400 underline-offset-4 hover:underline": variant === "link",
        },
        className
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";

export { Button };