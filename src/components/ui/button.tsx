// Adapted from ekmas/neobrutalism-components (MIT, © Samuel Breznjak)
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "../../lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-base text-sm font-heading transition-all gap-2 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60",
  {
    variants: {
      variant: {
        default: "text-main-foreground bg-main border-2 border-border shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none",
        neutral: "bg-secondary-background text-foreground border-2 border-border shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none",
        pink: "bg-pink text-black border-2 border-border shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none",
        dark: "bg-foreground text-main border-2 border-border shadow-[5px_5px_0_0_#ff5ec4] hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none",
        ghost: "bg-transparent text-foreground hover:underline",
      },
      size: { default: "h-11 px-5", sm: "h-9 px-3 text-xs", lg: "h-14 px-8 text-lg" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}
