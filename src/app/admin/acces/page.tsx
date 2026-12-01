import { AdminIntro, AdminSection, AdminTable, StatusBadge } from "@/components/admin/ui";
import { ClassAssigner, CreateAccessForm, InviteDecisionButtons, InviteGenerator, InviteRevokeButton, RoleButtons } from "@/components/admin/controls";
import { adminRoutes } from "@/config/admin-nav";
import { ADMIN_ROLES, adminRoleLabels, requireAdminRoles } from "@/lib/admin/session";
import { getClassFormations, getTrainerAssignments, searchUsers } from "@/lib/admin/queries";
import { getAccessInvites } from "@/lib/invites/queries";

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });

export default async function AccesPage({ searchParams }: PageProps<"/admin/acces">) {
  const ctx = await requireAdminRoles(["admin"], adminRoutes.access);
  const sp = await searchParams;
  const q = typeof sp.q === "string" && sp.q ? sp.q : undefined;
  const [users, { assignments, classes }, formations, invites] = await Promise.all([
    searchUsers(ctx, q),
    getTrainerAssignments(ctx),
    getClassFormations(ctx),
    getAccessInvites(ctx),
  ]);
  const formationChoices = formations.filter((f, i, all) => all.findIndex((o) => o.id === f.id) === i);

  return (
    <>
      <AdminIntro
        title="Accès & rôles"
        subtitle="Liens d'inscription, création des accès et attribution des profils. Chaque rôle ouvre uniquement les sections de sa mission ; toutes les opérations sont tracées dans le journal d'audit."
      />

      <div className="mb-6">
        <AdminSection title="Liens d'inscription">
          <p className="mb-4 text-sm text-blanc/60">
            Générez un lien d&apos;accès pour une personne précise — un étudiant (ex. EDS · Niveau 1), un formateur avec sa classe, ou un
            membre de l&rsquo;équipe. Transmettez-le : la personne s&apos;inscrit elle-même (nom, e-mail, mot de passe), sa demande arrive
            ici, et vous la validez pour ouvrir son accès.
          </p>
          <InviteGenerator classes={classes} staffRoles={ADMIN_ROLES.filter((r) => r !== "trainer").map((r) => ({ value: r, label: adminRoleLabels[r] }))} />
        </AdminSection>
      </div>

      {invites.pending.length > 0 && (
        <div className="mb-6">
          <AdminSection title="Demandes à valider">
            <AdminTable head={["Personne", "Accès demandé", "Reçue le", "Décision"]}>
              {invites.pending.map((i) => (
                <tr key={i.id}>
                  <td className="px-2 py-3">
                    <p className="text-blanc">{i.applicantName}</p>
                    <p className="text-xs text-blanc/50">{i.applicantEmail}</p>
                  </td>
                  <td className="px-2 py-3 text-blanc/80">{i.label}</td>
                  <td className="px-2 py-3 text-xs text-blanc/50">{i.registeredAt ? dateTime.format(new Date(i.registeredAt)) : "—"}</td>
                  <td className="px-2 py-3">
                    <InviteDecisionButtons inviteId={i.id} />
                  </td>
                </tr>
              ))}
            </AdminTable>
          </AdminSection>
        </div>
      )}

      {invites.active.length > 0 && (
        <div className="mb-6">
          <AdminSection title="Liens actifs">
            <p className="mb-3 text-xs text-blanc/45">
              Un lien n&apos;est affiché en clair qu&apos;à sa génération. Il devient inactif dès que la personne envoie son inscription.
            </p>
            <AdminTable head={["Accès", "Créé le", "Expire le", ""]}>
              {invites.active.map((i) => (
                <tr key={i.id}>
                  <td className="px-2 py-3 text-blanc/80">{i.label}</td>
                  <td className="px-2 py-3 text-xs text-blanc/50">{dateOnly.format(new Date(i.createdAt))}</td>
                  <td className="px-2 py-3 text-xs text-blanc/50">{i.expiresAt ? dateOnly.format(new Date(i.expiresAt)) : "—"}</td>
                  <td className="px-2 py-3">
                    <InviteRevokeButton inviteId={i.id} />
                  </td>
                </tr>
              ))}
            </AdminTable>
          </AdminSection>
        </div>
      )}

      {invites.history.length > 0 && (
        <div className="mb-6">
          <AdminSection title="Historique des liens">
            <AdminTable head={["Accès", "Personne", "Statut", "Décision le"]}>
              {invites.history.map((i) => (
                <tr key={i.id}>
                  <td className="px-2 py-3 text-blanc/80">{i.label}</td>
                  <td className="px-2 py-3">
                    <p className="text-blanc">{i.applicantName || "—"}</p>
                    {i.applicantEmail && <p className="text-xs text-blanc/50">{i.applicantEmail}</p>}
                  </td>
                  <td className="px-2 py-3">
                    <StatusBadge status={i.status} />
                  </td>
                  <td className="px-2 py-3 text-xs text-blanc/50">{i.decidedAt ? dateOnly.format(new Date(i.decidedAt)) : "—"}</td>
                </tr>
              ))}
            </AdminTable>
          </AdminSection>
        </div>
      )}

      <div className="mb-6">
        <AdminSection title="Créer un accès">
          <p className="mb-4 text-sm text-blanc/60">
            Étudiant admis hors de la plateforme ou nouveau membre de l&rsquo;équipe : son compte, son profil et sa notification de bienvenue sont
            créés. Transmettez-lui ensuite le lien de première connexion.
          </p>
          <CreateAccessForm formations={formationChoices} staffRoles={ADMIN_ROLES.map((r) => ({ value: r, label: adminRoleLabels[r] }))} />
        </AdminSection>
      </div>

      <form method="get" className="mb-6 flex flex-wrap gap-2" role="search" aria-label="Rechercher un compte">
        <input
          name="q"
          defaultValue={q}
          placeholder="Nom ou e-mail du compte"
          className="min-h-11 min-w-56 flex-1 rounded-xl border border-line bg-noir-soft px-3 text-sm text-blanc outline-none focus:border-or/60"
          aria-label="Recherche"
        />
        <button type="submit" className="min-h-11 rounded-xl bg-gradient-or px-5 text-sm font-semibold text-noir shadow-gold">
          Rechercher
        </button>
      </form>

      <AdminSection title={q ? `Résultats pour « ${q} »` : "Comptes avec accès"}>
        {users.length ? (
          <AdminTable head={["Compte", "Profils d'administration", "Classe (formateur)"]}>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-2 py-3">
                  <p className="text-blanc">{u.name}</p>
                  <p className="text-xs text-blanc/50">{u.email}</p>
                </td>
                <td className="px-2 py-3"><RoleButtons userId={u.id} roles={u.roles} /></td>
                <td className="px-2 py-3">
                  {u.roles.includes("trainer") && !u.roles.includes("admin") ? (
                    <ClassAssigner trainerId={u.id} classes={classes} current={assignments.find((a) => a.trainerId === u.id) ?? null} />
                  ) : (
                    <span className="text-xs text-blanc/40">—</span>
                  )}
                </td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <p className="text-sm text-blanc/50">{q ? "Aucun compte trouvé." : "Aucun profil administratif attribué pour le moment — recherchez un compte pour commencer."}</p>
        )}
      </AdminSection>

      <p className="mt-4 text-xs text-blanc/45">
        Le rôle « Administrateur » ouvre toutes les sections, y compris cette page — il n&rsquo;a pas de classe : il crée les accès et gère l&rsquo;équipe. Un
        membre ne peut pas retirer son propre accès administrateur. Chaque formateur a une seule classe — une formation et un niveau (ex. EDS · Niveau 2) : il
        gère les étudiants dont c&rsquo;est le niveau en cours.
      </p>
    </>
  );
}
