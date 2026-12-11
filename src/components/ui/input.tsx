// Adapted from ekmas/neobrutalism-components (MIT, © Samuel Breznjak)
import * as React from "react";
import { cn } from "../../lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn("flex h-14 w-full rounded-base border-2 border-border bg-secondary-background px-4 text-base font-base text-foreground placeholder:text-foreground/45 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2", className)}
      {...props}
    />
  );
}
