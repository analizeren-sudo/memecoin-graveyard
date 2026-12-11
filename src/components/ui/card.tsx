// Adapted from ekmas/neobrutalism-components (MIT, © Samuel Breznjak)
import * as React from "react";
import { cn } from "../../lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-base border-2 border-border bg-secondary-background text-foreground shadow-shadow", className)} {...props} />;
}
