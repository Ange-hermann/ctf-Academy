import Link from "next/link";
import { Link2Off } from "lucide-react";
import { AuthShell } from "@/components/forms/auth-shell";
import { InviteRegisterForm } from "@/components/forms/invite-register-form";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/navigation";
import { getInviteInfo } from "@/lib/invites/queries";
import { pageMetadata } from "@/lib/seo";
import { getSiteSettings } from "@/lib/site-settings";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata = pageMetadata({
  title: "Inscription sur invitation",
  description: "Créez votre accès CTF ACADEMY grâce au lien transmis par l'équipe.",
  path: "/rejoindre",
  noIndex: true,
});

const CLOSED_MESSAGES: Record<string, { title: string; body: string }> = {
  used: {
    title: "Ce lien a déjà été utilisé",
    body: "Une inscription a déjà été envoyée avec ce lien. Si c'était vous, votre demande est en cours de validation : vous pourrez vous connecter dès que l'équipe l'aura validée.",
  },
  revoked: {
    title: "Ce lien n'est plus valide",
    body: "Le lien a été révoqué ou la demande a été traitée. Demandez un nouveau lien à l'équipe si besoin.",
  },
  expired: {
    title: "Ce lien a expiré",
    body: "Les liens d'invitation ont une durée de validité limitée. Demandez un nouveau lien à l'équipe.",
  },
  invalid: {
    title: "Lien invalide",
    body: "Ce lien ne correspond à aucune invitation. Vérifiez qu'il a été copié en entier, ou demandez un nouveau lien à l'équipe.",
  },
};

/** Page d'inscription via un lien d'invitation à usage unique, généré dans /admin/acces. */
export default async function JoinPage({ params }: PageProps<"/rejoindre/[token]">) {
  const { token } = await params;
  const [info, settings] = await Promise.all([getInviteInfo(token), getSiteSettings()]);

  return (
    <AuthShell
      title="Inscription sur invitation"
      subtitle="L'équipe vous a transmis un lien d'accès. Créez votre compte : votre demande part ensuite en validation."
      breadcrumb={[
        { label: "Mon compte", href: "/compte" },
        { label: "Invitation", href: `/rejoindre/${token}` },
      ]}
    >
      {info.state === "open" ? (
        <InviteRegisterForm token={token} kind={info.kind} targetLabel={info.targetLabel} feesWaived={info.feesWaived} />
      ) : (
        <div className="rounded-2xl border border-line bg-noir-card p-6 text-center">
          <Link2Off aria-hidden className="mx-auto size-10 text-or" />
          <p className="mt-4 text-lg font-semibold text-blanc">{CLOSED_MESSAGES[info.reason].title}</p>
          <p className="mt-2 text-blanc/70">{CLOSED_MESSAGES[info.reason].body}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button asChild variant="outline">
              <Link href={routes.login}>Se connecter</Link>
            </Button>
            {settings.whatsappNumber && (
              <Button asChild variant="outline">
                <a
                  href={whatsappLink(settings.whatsappNumber, "Bonjour CTF ACADEMY, mon lien d'inscription ne fonctionne pas.")}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Écrire sur WhatsApp
                </a>
              </Button>
            )}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
