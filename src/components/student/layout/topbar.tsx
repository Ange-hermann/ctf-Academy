"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, LogOut, Menu, MessageCircle, Search, Settings, UserRound } from "lucide-react";
import { Emblem } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { NotificationBell } from "@/components/student/layout/notification-bell";
import { useShellData } from "@/components/student/layout/shell-data";
import { routes } from "@/config/navigation";
import { studentRoutes } from "@/config/student-nav";
import { signOutAction } from "@/lib/auth/actions";
import { useStudentUi } from "@/lib/student/ui-store";

export type ShellUser = {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl: string | null;
};

export function Avatar({
  user,
  size = 36,
}: {
  user: Pick<ShellUser, "firstName" | "lastName" | "avatarUrl">;
  size?: number;
}) {
  const initials = `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase() || "?";
  return user.avatarUrl ? (
    <Image
      src={user.avatarUrl}
      alt=""
      width={size}
      height={size}
      className="rounded-full border border-or/40 object-cover"
      style={{ width: size, height: size }}
      unoptimized
    />
  ) : (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="grid place-items-center rounded-full border border-or/40 bg-gradient-or font-display text-sm font-semibold text-noir"
    >
      {initials}
    </span>
  );
}

function UserMenu({ user }: { user: ShellUser }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-blanc/85 transition-colors hover:bg-or/10 hover:text-or-light";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="user-menu"
        aria-label="Menu du compte"
        className="grid size-11 place-items-center rounded-full transition-colors hover:bg-or/10"
      >
        <Avatar user={user} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id="user-menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="absolute top-13 right-0 z-50 w-64 origin-top-right rounded-2xl border border-or/30 bg-noir-card/98 p-2 shadow-card"
          >
            <div className="border-b border-line px-3 pt-2 pb-3">
              <p className="truncate font-semibold text-blanc">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate text-sm text-blanc/55">{user.email}</p>
            </div>
            <div className="pt-2">
              <Link href={studentRoutes.profile} className={item} onClick={() => setOpen(false)}>
                <UserRound aria-hidden className="size-4.5 text-or" /> Mon profil
              </Link>
              <Link href={`${studentRoutes.profile}#preferences`} className={item} onClick={() => setOpen(false)}>
                <Settings aria-hidden className="size-4.5 text-or" /> Préférences
              </Link>
              <Link href={routes.home} className={item} onClick={() => setOpen(false)}>
                <Emblem size={18} className="size-4.5" /> Site de CTF ACADEMY
              </Link>
              <form action={signOutAction}>
                <button type="submit" className={item}>
                  <LogOut aria-hidden className="size-4.5 text-or" /> Se déconnecter
                </button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BellLoader() {
  const data = useShellData();
  return <NotificationBell initial={data.notifications} />;
}

/** Barre supérieure — même format que l'administration : menu mobile, identité, recherche, notifications, compte. */
export function Topbar({ user, formationAcronym, onMenu }: { user: ShellUser; formationAcronym: string; onMenu: () => void }) {
  const setPalette = useStudentUi((s) => s.setPalette);
  return (
    <header className="sticky top-0 z-30 flex h-[calc(4.5rem+env(safe-area-inset-top))] items-center gap-3 border-b border-line bg-noir/90 pt-[env(safe-area-inset-top)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] backdrop-blur-md sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))]">
      <button
        type="button"
        className="grid size-11 place-items-center rounded-xl border border-line text-or transition-colors hover:bg-or/10 lg:hidden"
        onClick={onMenu}
        aria-label="Ouvrir le menu"
      >
        <Menu aria-hidden className="size-5" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-blanc">
          {user.firstName} {user.lastName}
        </p>
        <p className="truncate text-xs text-or-light/80">Étudiant · {formationAcronym}</p>
      </div>
      <button
        type="button"
        onClick={() => setPalette(true)}
        className="flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 text-sm text-blanc/55 transition-colors hover:border-or/40 hover:text-blanc lg:px-4"
        aria-label="Rechercher un cours, une leçon, un message…"
      >
        <Search aria-hidden className="size-4.5 text-or" />
        <span className="hidden lg:inline">Rechercher</span>
        <kbd className="ml-auto hidden rounded-md border border-line px-1.5 py-0.5 text-xs lg:block">Ctrl K</kbd>
      </button>
      <Link
        href={studentRoutes.messages}
        aria-label="Messages"
        title="Messages"
        className="hidden size-11 place-items-center rounded-xl border border-line text-blanc/70 transition-colors hover:bg-or/10 hover:text-or-light sm:grid"
      >
        <MessageCircle aria-hidden className="size-5" />
      </Link>
      <Suspense
        fallback={
          <span className="grid size-11 place-items-center text-blanc/40">
            <Bell aria-hidden className="size-5" />
          </span>
        }
      >
        <BellLoader />
      </Suspense>
      <ThemeToggle className="rounded-xl text-blanc/75 hover:text-or-light" iconClassName="size-5" />
      <UserMenu user={user} />
    </header>
  );
}
