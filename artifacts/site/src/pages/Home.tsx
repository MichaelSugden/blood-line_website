import { t, type Locale } from "@workspace/i18n";

export function Home({ locale }: { locale: Locale }) {
  return (
    <main id="content" className="mx-auto max-w-3xl px-6 py-24">
      <h1 className="text-4xl font-bold">Bloodline</h1>
      <p className="mt-4 text-lg">{t(locale, "home.placeholder")}</p>
    </main>
  );
}
