import { fixedPath, t, type Locale } from "@workspace/i18n";

export function NotFound({ locale }: { locale: Locale }) {
  return (
    <main id="content" className="mx-auto max-w-3xl px-6 py-24">
      <h1 className="text-4xl font-bold">{t(locale, "notFound.heading")}</h1>
      <p className="mt-4">
        <a className="underline" href={fixedPath("home", locale)}>
          {t(locale, "notFound.home")}
        </a>
      </p>
    </main>
  );
}
