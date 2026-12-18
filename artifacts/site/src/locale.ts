import { FIXED_PATHS, type FixedPageKey, type Locale } from "@workspace/i18n";
import { createContext, useContext } from "react";

// Language of the page being rendered; set once in App.
export const LocaleContext = createContext<Locale>("en");

export const useLocale = () => useContext(LocaleContext);

// Fixed page paths in the page's language.
export function usePaths(): Record<FixedPageKey, string> {
  const locale = useLocale();
  return Object.fromEntries(Object.entries(FIXED_PATHS).map(([k, v]) => [k, v[locale]])) as Record<FixedPageKey, string>;
}
