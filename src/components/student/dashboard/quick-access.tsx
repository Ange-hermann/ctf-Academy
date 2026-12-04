import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { studentIcons } from "@/components/student/layout/icons";
import type { StudentNavItem } from "@/config/student-nav";
import { cn } from "@/lib/utils";

export type QuickItem = StudentNavItem & { metric: string; highlight?: boolean };

/** Accès rapides : carte plate noir & or, même format que les StatCard de l'administration. */
export function QuickAccess({ items }: { items: QuickItem[] }) {
  return (
    <section aria-labelledby="quick-title">
      <h2 id="quick-title" className="mb-4 font-display text-base font-semibold text-blanc">
        Accès rapides
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {items.map((item, i) => {
          const Icon = studentIcons[item.icon];
          return (
            <li
              key={item.href}
              className={cn(i === items.length - 1 && items.length % 2 === 1 && "col-span-2 lg:col-span-1")}
            >
              <Link
                href={item.href}
                className="block h-full rounded-2xl border border-or/25 bg-noir-card p-4 shadow-card transition-colors hover:border-or/50 sm:p-5"
              >
                <div className="flex items-start justify-between">
                  <span className="grid size-9 place-items-center rounded-xl border border-or/30 bg-or/10 text-or-light">
                    <Icon aria-hidden className="size-4.5" />
                  </span>
                  <ArrowUpRight aria-hidden className="size-4 text-or/50 transition-colors group-hover:text-or-light" />
                </div>
                <p className="mt-4 font-semibold text-blanc">{item.label}</p>
                <p className={cn("mt-1 text-sm", item.highlight ? "font-semibold text-or-light" : "text-blanc/55")}>
                  {item.metric}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
