import "server-only";
import { getDb } from "@/lib/db";
import { adminRoleLabels, hasAdminRole, type AdminRole } from "@/lib/admin/session";
import { hashToken } from "@/lib/registration/store";
import type { StudentContext } from "@/lib/student/session";

/** Lecture des liens d'invitation : affichage public du jeton et tableaux de /admin/acces. */

type InviteRefs = {
  kind: string;
  formations: { slug: string; name: string } | null;
  levels: { number: number } | null;
};

/** Libellé de la cible du lien, ex. « Étudiant — École des STAFs · Niveau 1 », « Formateur — EDM · Niveau 2 ». */
export const inviteTargetLabel = (i: InviteRefs) => {
  if (i.kind === "student" || i.kind === "trainer") {
    const base = i.kind === "student" ? `Étudiant — ${i.formations?.name ?? ""}` : `Formateur — ${i.formations?.slug.toUpperCase() ?? ""}`;
    return i.levels ? `${base} · Niveau ${i.levels.number}` : base;
  }
  return adminRoleLabels[i.kind as AdminRole] ?? i.kind;
};

const inviteInclude = {
  formations: { select: { slug: true, name: true } },
  levels: { select: { number: true } },
} as const;

// ───────────────────────── Page publique /rejoindre/[token] ─────────────────────────

export type InviteInfo =
  | { state: "open"; kind: string; targetLabel: string; feesWaived: boolean }
  | { state: "closed"; reason: "used" | "revoked" | "expired" | "invalid" };

/** Infos d'affichage d'un lien d'invitation (jeton → haché ; rien d'autre n'est exposé). */
export async function getInviteInfo(token: string): Promise<InviteInfo> {
  const db = getDb();
  if (!db) return { state: "closed", reason: "invalid" };
  let invite;
  try {
    invite = await db.access_invites.findUnique({
      where: { token_hash: hashToken(token) },
      include: inviteInclude,
    });
  } catch {
    // Base injoignable : la page publique dégrade en « lien invalide » plutôt qu'en erreur serveur.
    return { state: "closed", reason: "invalid" };
  }
  if (!invite) return { state: "closed", reason: "invalid" };
  if (invite.status === "pending" || invite.status === "approved") return { state: "closed", reason: "used" };
  if (invite.status === "rejected" || invite.status === "revoked") return { state: "closed", reason: "revoked" };
  if (invite.expires_at && invite.expires_at < new Date()) return { state: "closed", reason: "expired" };
  return { state: "open", kind: invite.kind, targetLabel: inviteTargetLabel(invite), feesWaived: invite.fees_waived };
}

// ───────────────────────── Page admin /admin/acces ─────────────────────────

export type InviteRow = {
  id: string;
  label: string;
  status: string;
  applicantName: string;
  applicantEmail: string;
  createdAt: string;
  expiresAt: string | null;
  registeredAt: string | null;
  decidedAt: string | null;
};

export type AccessInvites = { pending: InviteRow[]; active: InviteRow[]; history: InviteRow[] };

/** Demandes en attente, liens actifs et historique récent — réservé à l'administrateur principal. */
export async function getAccessInvites(ctx: StudentContext): Promise<AccessInvites> {
  if (!hasAdminRole(ctx, ["admin"])) throw new Error("Accès non autorisé à cette section.");
  const empty: AccessInvites = { pending: [], active: [], history: [] };
  const db = getDb();
  if (!db) return empty;

  let rows;
  try {
    rows = await db.access_invites.findMany({ orderBy: { created_at: "desc" }, take: 200, include: inviteInclude });
  } catch {
    return empty;
  }
  const now = new Date();
  const expired = (r: { status: string; expires_at: Date | null }) => r.status === "open" && r.expires_at != null && r.expires_at < now;
  const toRow = (r: (typeof rows)[number], status?: string): InviteRow => ({
    id: r.id,
    label: inviteTargetLabel(r),
    status: status ?? r.status,
    applicantName: r.applicant_name,
    applicantEmail: r.applicant_email,
    createdAt: r.created_at.toISOString(),
    expiresAt: r.expires_at?.toISOString() ?? null,
    registeredAt: r.registered_at?.toISOString() ?? null,
    decidedAt: r.decided_at?.toISOString() ?? null,
  });

  return {
    pending: rows
      .filter((r) => r.status === "pending")
      .sort((a, b) => (a.registered_at?.getTime() ?? 0) - (b.registered_at?.getTime() ?? 0))
      .map((r) => toRow(r)),
    active: rows.filter((r) => r.status === "open" && !expired(r)).map((r) => toRow(r)),
    history: rows
      .filter((r) => r.status !== "pending" && (r.status !== "open" || expired(r)))
      .slice(0, 20)
      .map((r) => toRow(r, expired(r) ? "expired" : r.status)),
  };
}

// ───────────────────────── Espace étudiant — demande en cours ─────────────────────────

/** Libellé de l'invitation en attente de validation pour cet utilisateur (page « Suivre ma candidature »). */
export async function getPendingInviteLabel(userId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const invite = await db.access_invites.findFirst({
      where: { user_id: userId, status: "pending" },
      orderBy: { registered_at: "desc" },
      include: inviteInclude,
    });
    return invite ? inviteTargetLabel(invite) : null;
  } catch {
    return null;
  }
}
