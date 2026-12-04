import { FormationIcon } from "@/components/brand/formation-icon";
import { ExampleBadge } from "@/components/ui/badge";
import type { Formation } from "@/content/formations";
import { churchVision } from "@/content/identity";

/** Bandeau d'accueil du tableau de bord — sobre, même format que les cartes d'administration. */
export function WelcomeBanner({
  firstName,
  greeting,
  formation,
  levelTitle,
  reference,
}: {
  firstName: string;
  greeting: string;
  formation: Formation;
  levelTitle: string | null;
  reference: string;
}) {
  const name = firstName || "à vous";
  return (
    <section
      aria-labelledby="welcome-title"
      className="rounded-2xl border border-or/25 bg-noir-card p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="font-display text-xs font-semibold tracking-[0.28em] text-or uppercase">{greeting}</p>
          <h1 id="welcome-title" className="font-display mt-2 text-2xl font-bold text-blanc sm:text-3xl">
            Bonjour, <span className="text-or-light">{name}</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-blanc/55 italic">« {churchVision.text} »</p>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-line bg-noir-soft p-3 pr-5">
          <FormationIcon icon={formation.icon} className="size-14" />
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.2em] text-or-light uppercase">
              Ma formation · {formation.acronym}
            </p>
            <p className="font-semibold text-blanc">{formation.name}</p>
            <p className="text-sm text-blanc/60">
              {levelTitle ?? "Parcours en cours"} · <span className="font-mono text-xs">{reference}</span>
            </p>
          </div>
          {reference.includes("-EX-") && <ExampleBadge className="ml-1 self-start" />}
        </div>
      </div>
    </section>
  );
}
