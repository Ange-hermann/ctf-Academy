"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { siteConfig } from "@/config/site";
import { isFormationSlug } from "@/content/formations";
import { getCountry } from "@/content/countries";
import { getDb } from "@/lib/db";
import { hasAdminRole, requireStaff } from "@/lib/admin/session";
import { inviteTargetLabel } from "@/lib/invites/queries";
import { getEmailSender } from "@/lib/notifications/email";
import { notifyMany, notifyOne } from "@/lib/notifications/notify";
import { accessApprovedEmail, accessRejectedEmail } from "@/lib/notifications/templates";
import { hashToken, newReference, newToken } from "@/lib/registration/store";
import { rateLimit, tooManyRequests } from "@/lib/security/rate-limit";
import { audit, type StudentContext } from "@/lib/student/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { inviteRegisterSchema, zodFieldErrors, type ActionResult } from "@/lib/validation/auth";

/**
 * Liens d'inscription sur invitation (/admin/acces → /rejoindre/[token]).
 * Un jeton à usage unique cible un profil précis ; l'inscription reste « en attente »
 * jusqu'à la décision de l'administrateur principal.
 */

const ACCESS_PATH = "/admin/acces";
const uuid = z.uuid();
const KINDS = ["student", "trainer", "admin", "admissions", "pedagogy", "finance", "supervisor", "pastor"] as const;

type GuardResult =
  | { ok: true; ctx: StudentContext; db: NonNullable<ReturnType<typeof getDb>> }
  | { ok: false; error: string };

async function guard(from: string): Promise<GuardResult> {
  const ctx = await requireStaff(from);
  if (!hasAdminRole(ctx, ["admin"])) return { ok: false, error: "Section réservée à l'administrateur principal." };
  const db = getDb();
  if (!db) return { ok: false, error: "Base de données indisponible." };
  return { ok: true, ctx, db };
}

/** Prévient les autres administrateurs d'une activité sur les accès. */
async function notifyAdmins(
  db: NonNullable<ReturnType<typeof getDb>>,
  exceptUserId: string,
  title: string,
  body: string,
) {
  const admins = await db.user_roles.findMany({ where: { role: "admin" }, select: { user_id: true } });
  await notifyMany(
    db,
    admins
      .filter((a) => a.user_id !== exceptUserId)
      .map((a) => ({ user_id: a.user_id, category: "validation" as const, title, body, href: ACCESS_PATH })),
  );
}

// ───────────────────────── Génération du lien ─────────────────────────

const generateSchema = z.object({
  kind: z.enum(KINDS),
  formationId: z.union([uuid, z.literal("")]).optional(),
  levelId: z.union([uuid, z.literal("")]).optional(),
  feesWaived: z.boolean(),
  validityDays: z.coerce.number().int().min(1, "Validité requise.").max(365),
});

/** Génère un lien d'invitation à usage unique ; le jeton en clair n'est retourné qu'ici (seul son haché est conservé). */
export async function generateInviteAction(input: unknown): Promise<ActionResult<{ link: string; label: string }>> {
  const parsed = generateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Vérifiez les champs indiqués.", fieldErrors: zodFieldErrors(parsed.error) };
  const g = await guard(ACCESS_PATH);
  if (!g.ok) return { ok: false, error: g.error };
  const { ctx, db } = g;

  const { kind, feesWaived, validityDays } = parsed.data;
  const formationId = parsed.data.formationId || null;
  const levelId = parsed.data.levelId || null;
  const needsClass = kind === "student" || kind === "trainer";

  let formation: { id: string; slug: string; name: string } | null = null;
  let level: { id: string; number: number } | null = null;
  if (needsClass) {
    if (!formationId) return { ok: false, error: "Choisissez la classe (formation et niveau)." };
    formation = await db.formations.findUnique({ where: { id: formationId }, select: { id: true, slug: true, name: true } });
    if (!formation) return { ok: false, error: "Formation introuvable." };
    if (levelId) {
      level = await db.levels.findFirst({ where: { id: levelId, formation_id: formation.id }, select: { id: true, number: true } });
      if (!level) return { ok: false, error: "Le niveau ne correspond pas à la formation." };
    }
  }

  const token = newToken();
  const created = await db.access_invites.create({
    data: {
      token_hash: hashToken(token),
      kind,
      formation_id: formation?.id ?? null,
      level_id: level?.id ?? null,
      fees_waived: kind === "student" ? feesWaived : true,
      created_by: ctx.userId,
      expires_at: new Date(Date.now() + validityDays * 86_400_000),
    },
    select: { id: true },
  });

  const label = inviteTargetLabel({ kind, formations: formation, levels: level });
  await audit(ctx.userId, "invite.generate", "access_invite", created.id, { kind, formation: formation?.slug ?? null, level: level?.number ?? null, validityDays });
  revalidatePath(ACCESS_PATH);
  return { ok: true, data: { link: `${siteConfig.url}/rejoindre/${token}`, label } };
}

// ───────────────────────── Inscription via le lien (public) ─────────────────────────

/** La personne s'inscrit : compte créé aussitôt, accès ouvert seulement après validation de l'équipe. */
export async function registerWithInviteAction(input: unknown): Promise<ActionResult> {
  const parsed = inviteRegisterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Vérifiez les champs indiqués.", fieldErrors: zodFieldErrors(parsed.error) };
  if (parsed.data.website) return { ok: false, error: "Requête refusée." };
  const limit = await rateLimit("invite-register", { limit: 6, windowMs: 10 * 60_000 });
  if (!limit.allowed) return { ok: false, error: tooManyRequests(limit.retryInSec) };

  const db = getDb();
  const admin = createSupabaseAdminClient();
  if (!db || !admin) return { ok: false, error: "L'inscription par invitation est momentanément indisponible." };

  const { token, firstName, lastName, email, phone, country, password } = parsed.data;
  let invite;
  try {
    invite = await db.access_invites.findUnique({
      where: { token_hash: hashToken(token) },
      include: { formations: { select: { slug: true, name: true } }, levels: { select: { number: true } } },
    });
  } catch {
    return { ok: false, error: "Service momentanément indisponible — réessayez dans un instant." };
  }
  if (!invite) return { ok: false, error: "Ce lien est invalide." };
  if (invite.status !== "open") return { ok: false, error: "Ce lien a déjà été utilisé ou n'est plus valide." };
  if (invite.expires_at && invite.expires_at < new Date()) return { ok: false, error: "Ce lien a expiré. Demandez un nouveau lien à l'équipe." };

  const dial = getCountry(country)?.dial ?? "";
  const { data, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: lastName, phone: `${dial}${phone}`, country },
  });
  if (createError || !data.user) {
    return { ok: false, error: "La création du compte a échoué — un compte existe peut-être déjà avec cet e-mail." };
  }
  const userId = data.user.id;

  // Le jeton ne peut servir qu'une fois : la prise du lien est atomique.
  const claimed = await db.access_invites.updateMany({
    where: { id: invite.id, status: "open" },
    data: {
      status: "pending",
      user_id: userId,
      registered_at: new Date(),
      applicant_name: `${firstName} ${lastName}`.trim(),
      applicant_email: email,
    },
  });
  if (!claimed.count) {
    await admin.auth.admin.deleteUser(userId);
    return { ok: false, error: "Ce lien a déjà été utilisé." };
  }

  try {
    await notifyAdmins(db, "", "Demande d'accès à valider", `${firstName} ${lastName} (${email}) — ${inviteTargetLabel(invite)}.`);
  } catch {
    // La notification de l'équipe ne doit jamais faire échouer l'inscription.
  }
  await audit(userId, "invite.register", "access_invite", invite.id, { kind: invite.kind });
  return { ok: true };
}

// ───────────────────────── Décision de l'équipe ─────────────────────────

const decisionSchema = z.object({ inviteId: uuid });

/** Valide la demande : rôle et rattachements exacts prévus par le lien, puis la personne peut se connecter. */
export async function approveInviteAction(input: unknown): Promise<ActionResult> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Requête invalide." };
  const g = await guard(ACCESS_PATH);
  if (!g.ok) return { ok: false, error: g.error };
  const { ctx, db } = g;

  const invite = await db.access_invites.findUnique({
    where: { id: parsed.data.inviteId },
    include: { formations: { select: { id: true, slug: true, name: true } }, levels: { select: { id: true, number: true } } },
  });
  if (!invite || invite.status !== "pending" || !invite.user_id) return { ok: false, error: "Demande introuvable ou déjà traitée." };
  const userId = invite.user_id;
  const now = new Date();

  try {
    await db.$transaction(async (tx) => {
      await tx.user_roles.upsert({
        where: { user_id_role: { user_id: userId, role: invite.kind } },
        create: { user_id: userId, role: invite.kind },
        update: {},
      });

      if (invite.kind === "student") {
        const formation = invite.formations!;
        const enrolled = await tx.applications.findFirst({
          where: { user_id: userId, formation_id: formation.id, admission_status: "admitted" },
          select: { id: true },
        });
        if (!enrolled && isFormationSlug(formation.slug)) {
          // Dossier créé par l'administration : admis ; réglé si l'accès est offert, paiement dû sinon.
          await tx.applications.create({
            data: {
              reference: newReference(formation.slug),
              user_id: userId,
              formation_id: formation.id,
              registration_status: "complete",
              payment_status: invite.fees_waived ? "confirmed" : "pending",
              admission_status: "admitted",
              submitted_at: now,
              completed_at: invite.fees_waived ? now : null,
              answers: { source: "access_invite", invite_id: invite.id, created_by: invite.created_by },
            },
          });
        }
        // Niveau d'entrée prévu par le lien : les niveaux antérieurs sont marqués validés à l'admission.
        if (invite.levels && invite.levels.number > 1) {
          const priors = await tx.levels.findMany({
            where: { formation_id: formation.id, number: { lt: invite.levels.number } },
            select: { id: true, number: true, title: true },
          });
          for (const l of priors) {
            const dup = await tx.validations.findFirst({
              where: { user_id: userId, level_id: l.id, kind: "level", decision: "granted" },
              select: { id: true },
            });
            if (!dup) {
              await tx.validations.create({
                data: {
                  user_id: userId,
                  formation_id: formation.id,
                  kind: "level",
                  level_id: l.id,
                  title: `Niveau ${l.number} — ${l.title}`,
                  description: `Validé à l'admission — entrée directe en niveau ${invite.levels.number}.`,
                  decision: "granted",
                  decided_at: now,
                  is_example: false,
                },
              });
            }
          }
        }
      } else if (invite.kind === "trainer") {
        await tx.trainer_assignments.upsert({
          where: { trainer_id: userId },
          create: { trainer_id: userId, formation_id: invite.formation_id!, level_id: invite.level_id },
          update: { formation_id: invite.formation_id!, level_id: invite.level_id },
        });
      }

      await tx.access_invites.update({
        where: { id: invite.id },
        data: { status: "approved", decided_by: ctx.userId, decided_at: now },
      });
    });
  } catch {
    return { ok: false, error: "La validation a échoué — aucune modification n'a été enregistrée." };
  }

  const label = inviteTargetLabel(invite);
  const isStudent = invite.kind === "student";
  const body = isStudent
    ? invite.fees_waived
      ? `Votre inscription en ${invite.formations!.name} est validée — votre espace étudiant vous attend.`
      : `Votre admission en ${invite.formations!.name} est accordée. Réglez les frais de formation depuis votre espace pour ouvrir l'accès complet.`
    : invite.kind === "trainer"
      ? `Vous êtes formateur de la classe « ${label.replace("Formateur — ", "")} » — votre espace d'administration est ouvert.`
      : `Le profil « ${label} » vous a été attribué — votre espace d'administration est ouvert.`;

  try {
    await notifyOne(db, userId, "validation", "Accès validé — bienvenue", body, isStudent ? "/espace-etudiant" : "/admin");
    await notifyAdmins(db, ctx.userId, "Demande d'accès validée", `${invite.applicant_name} (${invite.applicant_email}) — ${label}.`);
    const firstName = invite.applicant_name.split(" ")[0] || invite.applicant_name;
    await getEmailSender().send({ to: invite.applicant_email, ...accessApprovedEmail({ firstName, targetLabel: label }) });
  } catch {
    // La décision est enregistrée : notifications et e-mail restent best-effort.
  }
  await audit(ctx.userId, "invite.approve", "access_invite", invite.id, { userId, kind: invite.kind });
  revalidatePath(ACCESS_PATH);
  if (isStudent) revalidatePath("/admin/candidatures");
  return { ok: true };
}

/** Refuse la demande : le compte créé à l'inscription est supprimé (l'e-mail redevient disponible) et la personne est prévenue. */
export async function rejectInviteAction(input: unknown): Promise<ActionResult> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Requête invalide." };
  const g = await guard(ACCESS_PATH);
  if (!g.ok) return { ok: false, error: g.error };
  const { ctx, db } = g;

  const invite = await db.access_invites.findUnique({
    where: { id: parsed.data.inviteId },
    include: { formations: { select: { slug: true, name: true } }, levels: { select: { number: true } } },
  });
  if (!invite || invite.status !== "pending") return { ok: false, error: "Demande introuvable ou déjà traitée." };

  await db.access_invites.update({
    where: { id: invite.id },
    data: { status: "rejected", decided_by: ctx.userId, decided_at: new Date() },
  });

  if (invite.user_id) {
    const admin = createSupabaseAdminClient();
    if (admin) await admin.auth.admin.deleteUser(invite.user_id);
  }
  try {
    const firstName = invite.applicant_name.split(" ")[0] || invite.applicant_name;
    if (invite.applicant_email) await getEmailSender().send({ to: invite.applicant_email, ...accessRejectedEmail({ firstName }) });
    await notifyAdmins(db, ctx.userId, "Demande d'accès refusée", `${invite.applicant_name} (${invite.applicant_email}) — ${inviteTargetLabel(invite)}.`);
  } catch {
    // E-mail et notifications restent best-effort.
  }
  await audit(ctx.userId, "invite.reject", "access_invite", invite.id, { userId: invite.user_id });
  revalidatePath(ACCESS_PATH);
  return { ok: true };
}

/** Révoque un lien qui n'a pas encore servi (une demande déposée doit être validée ou refusée). */
export async function revokeInviteAction(input: unknown): Promise<ActionResult> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Requête invalide." };
  const g = await guard(ACCESS_PATH);
  if (!g.ok) return { ok: false, error: g.error };
  const { ctx, db } = g;

  const invite = await db.access_invites.findUnique({ where: { id: parsed.data.inviteId } });
  if (!invite) return { ok: false, error: "Lien introuvable." };
  if (invite.status === "pending") return { ok: false, error: "Une demande est déjà déposée sur ce lien : validez-la ou refusez-la." };
  if (invite.status !== "open") return { ok: false, error: "Ce lien n'est plus actif." };

  await db.access_invites.update({
    where: { id: invite.id },
    data: { status: "revoked", decided_by: ctx.userId, decided_at: new Date() },
  });
  await audit(ctx.userId, "invite.revoke", "access_invite", invite.id, {});
  revalidatePath(ACCESS_PATH);
  return { ok: true };
}
