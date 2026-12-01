-- Liens d'inscription sur invitation (Accès & rôles) :
-- l'administrateur principal génère un lien à usage unique ciblant un profil précis
-- (étudiant d'une formation et d'un niveau d'entrée, formateur d'une classe, ou rôle d'équipe).
-- La personne s'inscrit via ce lien, l'équipe valide la demande, puis l'accès est ouvert.

create type public.invite_status as enum ('open', 'pending', 'approved', 'rejected', 'revoked');

create table public.access_invites (
  id              uuid primary key default gen_random_uuid(),
  token_hash      text not null unique, -- SHA-256 du jeton ; le lien en clair n'est jamais stocké
  kind            public.app_role not null,
  formation_id    uuid references public.formations (id) on delete cascade,
  level_id        uuid references public.levels (id) on delete set null,
  fees_waived     boolean not null default true, -- étudiant : accès offert (réglé) ou paiement dû à la validation
  status          public.invite_status not null default 'open',
  -- Coordonnées saisies par la personne à l'inscription (conservées après décision pour le journal).
  applicant_name  text not null default '',
  applicant_email text not null default '',
  created_by      uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  expires_at      timestamptz,
  user_id         uuid references public.profiles (id) on delete set null,
  registered_at   timestamptz,
  decided_by      uuid references public.profiles (id),
  decided_at      timestamptz,
  check (
    (kind in ('student', 'trainer') and formation_id is not null)
    or (kind not in ('student', 'trainer') and formation_id is null and level_id is null)
  )
);

comment on table public.access_invites is 'Liens d''inscription à usage unique générés dans /admin/acces.';

create index access_invites_status_idx on public.access_invites (status, created_at desc);

alter table public.access_invites enable row level security;
-- Aucune policy : la table n'est lue ni écrite que par le serveur (rôle propriétaire, hors RLS).
