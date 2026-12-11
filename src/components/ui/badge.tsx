// Adapted from ekmas/neobrutalism-components (MIT, © Samuel Breznjak)
import * as React from "react";
import { cn } from "../../lib/utils";

export function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("inline-flex items-center gap-1 rounded-base border-2 border-border px-2.5 py-0.5 text-xs font-heading whitespace-nowrap", className)} {...props} />;
}
