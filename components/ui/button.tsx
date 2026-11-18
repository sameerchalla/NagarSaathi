"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "destructive" | "ghost";
  size?: "lg" | "md" | "sm";
  isLoading?: boolean;
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      isLoading = false,
      asChild = false,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const variantStyles = {
      primary:
        "bg-primary text-primary-foreground hover:bg-primary-hover active:scale-[0.98] shadow-sm",
      secondary:
        "bg-slate-100 text-slate-900 hover:bg-slate-200 active:scale-[0.98]",
      outline:
        "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 active:scale-[0.98]",
      destructive:
        "bg-destructive text-destructive-foreground hover:bg-destructive-hover active:scale-[0.98] shadow-sm",
      ghost:
        "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
    };

    const sizeStyles = {
      lg: "h-12 px-6 text-base font-semibold rounded-md", // 48px
      md: "min-h-[44px] px-4 py-2.5 text-base font-semibold rounded-md", // 44px
      sm: "min-h-[36px] px-3 py-1.5 text-sm font-semibold rounded-md", // 36px (dense desktop only)
    };

    if (asChild) {
      return (
        <Slot
          className={cn(
            "inline-flex items-center justify-center font-medium transition-colors select-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:pointer-events-none disabled:opacity-50",
            variantStyles[variant],
            sizeStyles[size],
            className
          )}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
        <button
        className={cn(
          "inline-flex items-center justify-center font-medium transition-colors select-none",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "disabled:pointer-events-none disabled:opacity-50",
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading ? "true" : undefined}
        {...props}
      >
        {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {children}
      </button >
    );
  }
);
Button.displayName = "Button";
