import type { ContentTypeName, Me } from "@workspace/api-zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { TYPE_LABELS } from "../screens/content-config";
import { Button } from "./ui";

// Page focus: the first screen after a load keeps the browser's focus; later route changes move it to the heading.
let routeChanged = false;
export const markRouteChange = () => {
  routeChanged = true;
};

export function Screen({ title, description, actions, children, back }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; back?: { href: string; label: string } }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | Bloodline admin`;
  }, [title]);
  useEffect(() => {
    if (routeChanged) h1.current?.focus();
  }, []);
  return (
    <div className="space-y-6">
      {back ? (
        <Link href={back.href} className="text-sm underline-offset-4 hover:underline">
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 ref={h1} id="screen-title" tabIndex={-1} className="text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

const CONTENT_NAV: ContentTypeName[] = ["case-studies", "posts", "services", "team-members", "labels", "locations", "client-logos"];

function NavLink({ href, children, onNavigate }: { href: string; children: ReactNode; onNavigate: () => void }) {
  const [location] = useLocation();
  const active = href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "block rounded-md px-3 py-1.5 text-sm text-foreground no-underline hover:bg-accent",
        active && "bg-accent font-semibold",
      )}
    >
      {children}
    </Link>
  );
}

// App frame: brand bar, navigation (Admin-only entries only for Admins), account links, and the screen.
export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const signOut = useMutation({
    mutationFn: () => api("POST", "/auth/logout"),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(["me"], null);
      navigate("/sign-in");
    },
  });
  const close = () => setOpen(false);
  const admin = me.role === "admin";
  return (
    <div className="min-h-screen bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow">
        Skip to content
      </a>
      <header className="border-b border-t-4 border-t-brand">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" className="lg:hidden" aria-expanded={open} aria-controls="admin-nav" onClick={() => setOpen((v) => !v)}>
              Menu
            </Button>
            <Link href="/" className="text-lg font-semibold text-foreground no-underline">
              Bloodline admin
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">
              {me.name} ({admin ? "Admin" : "Editor"})
            </span>
            <Link href="/account" className="underline-offset-4 hover:underline">
              Account
            </Link>
            <Button variant="outline" size="sm" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl gap-8 px-4 py-6">
        <nav id="admin-nav" aria-label="Admin" className={cn("w-56 shrink-0 space-y-6", open ? "block" : "hidden lg:block")}>
          <ul className="space-y-1">
            <li>
              <NavLink href="/" onNavigate={close}>
                Dashboard
              </NavLink>
            </li>
          </ul>
          <div className="space-y-1">
            <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Content</h2>
            <ul className="space-y-1">
              {CONTENT_NAV.map((t) => (
                <li key={t}>
                  <NavLink href={`/content/${t}`} onNavigate={close}>
                    {TYPE_LABELS[t].plural}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Site</h2>
            <ul className="space-y-1">
              <li>
                <NavLink href="/media" onNavigate={close}>
                  Media library
                </NavLink>
              </li>
              <li>
                <NavLink href="/pages" onNavigate={close}>
                  Pages and SEO
                </NavLink>
              </li>
              <li>
                <NavLink href="/redirects" onNavigate={close}>
                  Redirects
                </NavLink>
              </li>
            </ul>
          </div>
          {admin ? (
            <div className="space-y-1" data-admin-nav>
              <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Admin</h2>
              <ul className="space-y-1">
                <li>
                  <NavLink href="/submissions" onNavigate={close}>
                    Submissions
                  </NavLink>
                </li>
                <li>
                  <NavLink href="/users" onNavigate={close}>
                    Users
                  </NavLink>
                </li>
                <li>
                  <NavLink href="/settings" onNavigate={close}>
                    Settings
                  </NavLink>
                </li>
                <li>
                  <NavLink href="/audit" onNavigate={close}>
                    Audit log
                  </NavLink>
                </li>
              </ul>
            </div>
          ) : null}
        </nav>
        <main id="main" tabIndex={-1} className={cn("min-w-0 flex-1", open && "hidden lg:block")}>
          {children}
        </main>
      </div>
    </div>
  );
}

// Frame for the screens before sign-in.
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen border-t-4 border-t-brand bg-muted/40">
      <main id="main" className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
        <p className="text-lg font-semibold">Bloodline admin</p>
        {children}
      </main>
    </div>
  );
}
