"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, BadgeCheck, Hourglass } from "lucide-react";
import { AccountFields } from "@/components/forms/account-fields";
import { FormError, HoneypotField } from "@/components/forms/auth-shell";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/navigation";
import { registerWithInviteAction } from "@/lib/invites/actions";
import { inviteRegisterSchema, type InviteRegisterInput } from "@/lib/validation/auth";

/** Inscription via un lien d'invitation : la demande part ensuite en validation côté équipe. */
export function InviteRegisterForm({ token, kind, targetLabel, feesWaived }: { token: string; kind: string; targetLabel: string; feesWaived: boolean }) {
  const isStudent = kind === "student";
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);
  const form = useForm<InviteRegisterInput>({
    resolver: zodResolver(inviteRegisterSchema),
    defaultValues: { token, firstName: "", lastName: "", email: "", phone: "", password: "", website: "" },
  });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(undefined);
      const res = await registerWithInviteAction(values);
      if (!res.ok) {
        setError(res.error);
        Object.entries(res.fieldErrors ?? {}).forEach(([k, m]) => form.setError(k as keyof InviteRegisterInput, { message: m }));
        return;
      }
      setSent(true);
    }),
  );

  if (sent) {
    return (
      <div className="rounded-2xl border border-or/30 bg-or/5 p-6 text-center">
        <Hourglass aria-hidden className="mx-auto size-10 text-or" />
        <p className="mt-4 text-lg font-semibold text-blanc">Demande envoyée</p>
        <p className="mt-2 text-blanc/70">
          L&apos;équipe CTF ACADEMY valide votre inscription <span className="font-medium text-or-light">{targetLabel}</span>. Dès
          qu&apos;elle est validée, vous pourrez vous connecter avec votre e-mail et votre mot de passe.
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link href={routes.login}>Aller à la connexion</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="relative space-y-5">
      <p className="flex gap-3 rounded-2xl border border-or/30 bg-or/5 p-4 text-sm text-blanc/75">
        <BadgeCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-or" />
        <span>
          Vous êtes invité·e à créer votre accès <strong className="text-or-light">{targetLabel}</strong>
          {isStudent
            ? feesWaived
              ? " — accès offert, aucun paiement ne vous sera demandé."
              : " — après validation, les frais de formation resteront à régler depuis votre espace."
            : " — votre demande sera validée par l'équipe avant l'ouverture de l'accès."}
        </span>
      </p>
      <FormError message={error} />
      <HoneypotField {...form.register("website")} />
      <input type="hidden" {...form.register("token")} />
      <AccountFields register={form.register} errors={form.formState.errors} watch={form.watch} setValue={form.setValue} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Envoi…" : "Envoyer ma demande"} <ArrowRight />
      </Button>
      <p className="text-center text-blanc/65">
        Déjà un compte ?{" "}
        <Link href={routes.login} className="font-semibold text-or-light hover:text-or">
          Se connecter
        </Link>
      </p>
    </form>
  );
}
