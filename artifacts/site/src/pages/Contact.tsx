import type { ContactData, CopyView, GlobalData } from "@workspace/content";
import { FIXED_PATHS } from "@workspace/i18n";
import { PageHead } from "../components/blocks";
import { ArrowRight } from "../components/icons";
import { Copy, T } from "../components/text";
import type { Crumb } from "../routes";

// A label such as "Name *": the asterisk is visual only (each required field carries `required`).
function FieldLabel({ c, htmlFor }: { c: CopyView | undefined; htmlFor: string }) {
  if (!c) return null;
  const star = c.text.endsWith(" *");
  return (
    <label htmlFor={htmlFor}>
      <Copy c={star ? { ...c, text: c.text.slice(0, -2), html: c.html.slice(0, -2) } : c} />
      {star ? <span aria-hidden="true"> *</span> : null}
    </label>
  );
}

// T10 Contact. The form posts to /contact/ without scripts; the POST handler arrives in batch B5.
export function Contact({ g, crumbs, d, selected }: { g: GlobalData; crumbs: Crumb[] | null; d: ContactData; selected: string | null }) {
  const c = d.copy;
  const countries: { code: string; name: string; cities: string[] }[] = [];
  for (const l of d.locations) {
    let group = countries.find((x) => x.code === l.countryCode);
    if (!group) countries.push((group = { code: l.countryCode, name: l.country, cities: [] }));
    group.cities.push(l.displayName);
  }
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="lead">
          <Copy c={c["1.lead"]} />
        </p>
      </PageHead>
      <section className="v2-box">
        <div className="v2-in v2-contact">
          <div>
            <div className="v2-text">
              <p>
                <Copy c={c["1.intro"]} />
              </p>
              <p>
                <Copy c={c["1.call-line"]} />
              </p>
            </div>
            <form className="v2-form" method="post" action={FIXED_PATHS.contact.en} aria-label={c["2.form-name"]?.text} style={{ marginTop: 40 }}>
              <p className="note">
                <Copy c={c["2.required-fields-note"]} />
              </p>
              <div className="v2-field">
                <FieldLabel c={c["2.field-1-label"]} htmlFor="f-name" />
                <input className="v2-input" id="f-name" name="name" type="text" autoComplete="name" required maxLength={120} />
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-2-label"]} htmlFor="f-email" />
                <input className="v2-input" id="f-email" name="email" type="email" autoComplete="email" required />
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-3-label"]} htmlFor="f-company" />
                <input className="v2-input" id="f-company" name="company" type="text" autoComplete="organization" maxLength={160} />
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-4-label"]} htmlFor="f-topic" />
                <select className="v2-input" id="f-topic" name="topic" required defaultValue={selected ?? ""}>
                  <option value="" disabled>
                    {c["2.field-4-first-option-not-selectable"]?.text}
                  </option>
                  {d.serviceOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                  <option value="full-service">{c["2.field-4-option-7"]?.text}</option>
                  <option value="other">{c["2.field-4-option-8"]?.text}</option>
                </select>
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-5-label"]} htmlFor="f-message" />
                <p className="help" id="f-message-help">
                  <Copy c={c["2.field-5-helper-text"]} />
                </p>
                <textarea className="v2-input" id="f-message" name="message" maxLength={5000} aria-describedby="f-message-help" />
              </div>
              <p className="privacy">
                <Copy c={c["2.privacy-line"]} link={c["2.privacy-link-to-privacy-policy"]} linkClass="v2-link" />
              </p>
              <button className="v2-btn" type="submit">
                <Copy c={c["2.submit-button"]} /> <ArrowRight />
              </button>
            </form>
          </div>
          <aside className="v2-aside">
            <div>
              <h2>
                <Copy c={c["4.section-heading"]} />
              </h2>
              {countries.map((country) => (
                <div key={country.code}>
                  <h3>
                    <T v={country.name} />
                  </h3>
                  <ul>
                    {country.cities.map((city) => (
                      <li key={city}>
                        <T v={city} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div>
              <h2>
                <Copy c={c["5.section-heading"]} />
              </h2>
              <p>
                <a className="v2-link" href={`mailto:${g.settings.publicEmail}`}>
                  <Copy c={c["5.email-link"]} />
                </a>
              </p>
              {g.settings.openingHours ? (
                <p>
                  <T v={g.settings.openingHours} />
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
