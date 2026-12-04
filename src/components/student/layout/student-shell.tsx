"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogOut, UserRound, X } from "lucide-react";
import { CommandPalette } from "@/components/student/layout/command-palette";
import { OfflineBanner } from "@/components/student/layout/offline-banner";
import { InstallBanner } from "@/components/pwa/install-banner";
import { ShellDataProvider, type ShellData } from "@/components/student/layout/shell-data";
import { SidebarNav, StudentSidebarEntries } from "@/components/student/layout/sidebar-nav";
import { Topbar, type ShellUser } from "@/components/student/layout/topbar";
import { BrandSidebar } from "@/components/shell/brand-sidebar";
import { SIDEBAR_COOKIE, formationNav, studentMainNav, studentRoutes } from "@/config/student-nav";
import type { FormationSlug } from "@/content/formations";
import { useStudentRealtime } from "@/hooks/student/use-realtime";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { signOutAction } from "@/lib/auth/actions";
import { useStudentUi } from "@/lib/student/ui-store";
import { cn } from "@/lib/utils";

type Props = {
  children: React.ReactNode;
  user: ShellUser;
  formation: { slug: FormationSlug; acronym: string; name: string };
  /** Notifications et compteurs : diffusés en streaming, ils ne retardent jamais l'affichage de la page. */
  shell: Promise<ShellData>;
  initialCollapsed: boolean;
};

const LESSON_PATH = /^\/espace-etudiant\/cours\/[^/]+\/[^/]+/;
const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export function StudentShell({ children, user, formation, shell, initialCollapsed }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [drawer, setDrawer] = useState(false);
  const { focusMode, setPalette, setFocusMode } = useStudentUi();
  const pendingG = useRef(0);
  const inLesson = LESSON_PATH.test(pathname);
  useScrollLock(drawer);

  const onRealtime = useCallback(
    (table: string) => {
      if (table === "messages" || table === "announcements") router.refresh();
    },
    [router],
  );
  useStudentRealtime(user.userId, onRealtime);

  useEffect(() => {
    if (!inLesson && focusMode) setFocusMode(false);
  }, [inLesson, focusMode, setFocusMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
        return;
      }
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === "g") {
        pendingG.current = Date.now();
      } else if (Date.now() - pendingG.current < 900) {
        const target = {
          d: studentRoutes.dashboard,
          c: studentRoutes.courses,
          e: studentRoutes.assessments,
          m: studentRoutes.messages,
        }[e.key];
        pendingG.current = 0;
        if (target) router.push(target);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, setPalette]);

  const toggle = () => {
    document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "open" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
    setCollapsed(!collapsed);
  };

  const formationItems = formationNav[formation.slug];

  return (
    <ShellDataProvider value={shell}>
      <div className="min-h-dvh bg-noir">
        <a
          href="#contenu"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] z-[400] -translate-y-24 rounded-xl bg-gradient-or px-4 py-3 font-semibold text-noir focus:translate-y-0"
        >
          Aller au contenu
        </a>
        {!focusMode && (
          <SidebarNav
            pathname={pathname}
            main={studentMainNav}
            formationItems={formationItems}
            formationLabel={formation.acronym}
            collapsed={collapsed}
            onToggle={toggle}
          />
        )}
        <div
          className={cn(
            "transition-[padding] duration-300 ease-out-expo",
            !focusMode && (collapsed ? "lg:pl-sidebar-rail" : "lg:pl-sidebar"),
          )}
        >
          {!focusMode && <Topbar user={user} formationAcronym={formation.acronym} onMenu={() => setDrawer(true)} />}
          <OfflineBanner />
          <div
            className={cn(
              "mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6 lg:px-10 lg:pt-8",
              focusMode ? "pb-10" : "pb-16",
            )}
          >
            {children}
          </div>
        </div>

        {/* Tiroir mobile — même rendu que la barre latérale dépliée (comme l'administration) */}
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de l'espace étudiant">
            <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-noir/80 backdrop-blur-sm" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 left-0 w-[86vw] max-w-sm bg-noir">
              <BrandSidebar
                variant="drawer"
                onClose={() => setDrawer(false)}
                homeHref={studentRoutes.dashboard}
                homeLabel="Tableau de bord"
                ribbon="CTF ACADEMY"
                navLabel="Navigation de l'espace étudiant mobile"
                collapsed={false}
                onToggle={() => setDrawer(false)}
                footer={
                  <div className="relative z-10 space-y-1 border-t border-line p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawer(false);
                        router.push(studentRoutes.profile);
                      }}
                      className="flex h-9 w-full items-center gap-3 rounded-[9px] px-4 font-nav text-xs tracking-[0.08em] text-blanc/60 uppercase transition-colors hover:bg-or/10 hover:text-or-light"
                    >
                      <UserRound aria-hidden className="size-4.5 text-or" />
                      Mon profil
                    </button>
                    <form action={signOutAction}>
                      <button
                        type="submit"
                        className="flex h-9 w-full items-center gap-3 rounded-[9px] px-4 font-nav text-xs tracking-[0.08em] text-blanc/60 uppercase transition-colors hover:bg-or/10 hover:text-or-light"
                      >
                        <LogOut aria-hidden className="size-4.5 text-or" />
                        Déconnexion
                      </button>
                    </form>
                  </div>
                }
              >
                <StudentSidebarEntries
                  pathname={pathname}
                  main={studentMainNav}
                  formationItems={formationItems}
                  formationLabel={formation.acronym}
                  collapsed={false}
                  onNavigate={() => setDrawer(false)}
                />
              </BrandSidebar>
              <button
                type="button"
                onClick={() => setDrawer(false)}
                className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20 grid size-10 place-items-center rounded-xl border border-line bg-noir/80 text-blanc/70 backdrop-blur-sm"
                aria-label="Fermer le menu"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
          </div>
        )}

        <CommandPalette
          items={[
            ...studentMainNav,
            ...formationItems,
            {
              label: "Mon profil",
              href: studentRoutes.profile,
              icon: "profile",
              description: "Informations et préférences",
            },
          ]}
        />
        <InstallBanner />
      </div>
    </ShellDataProvider>
  );
}
