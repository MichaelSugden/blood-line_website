import { fixedPath, LOCALES, localeFromPath, type Locale } from "@workspace/i18n";

export type RouteId = "home" | "notFound";

// Serialised into the page as __DATA__ and read again on hydration.
export type PageData = {
  routeId: RouteId;
  locale: Locale;
  status: number;
};

// Matches a request path to a page; anything unknown is the 404 page in the path's locale.
export function resolvePage(pathname: string): PageData {
  for (const locale of LOCALES) {
    if (pathname === fixedPath("home", locale)) return { routeId: "home", locale, status: 200 };
  }
  return { routeId: "notFound", locale: localeFromPath(pathname), status: 404 };
}
