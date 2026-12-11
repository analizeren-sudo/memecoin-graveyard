// Adapted from ekmas/neobrutalism-components (MIT, © Samuel Breznjak)
import { cn } from "../../lib/utils";

export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const row = (aria?: boolean) => (
    <div className={cn("whitespace-nowrap py-3", aria ? "absolute top-0 animate-marquee2" : "animate-marquee")} aria-hidden={aria}>
      {items.map((item, i) => <span key={i} className="mx-5 text-lg font-heading uppercase tracking-wide">{item}</span>)}
    </div>
  );
  return <div className={cn("relative flex w-full overflow-x-hidden border-y-2 border-border", className)}>{row()}{row(true)}</div>;
}
