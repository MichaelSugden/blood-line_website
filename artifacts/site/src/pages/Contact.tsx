import {
  CONTACT_FIELDS,
  CONTACT_LIMITS,
  type ContactField,
  type ContactFieldCode,
  type ContactFieldErrors,
  type ContactFormState,
} from "@workspace/api-zod/limits";
import type { ContactData, CopyView, GlobalData } from "@workspace/content";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { PageHead } from "../components/blocks";
import { ArrowRight } from "../components/icons";
import { Copy, fill, T } from "../components/text";
import type { Crumb } from "../routes";
import { useLocale, usePaths } from "../locale";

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

// Copy line per field error (contact.md section 3). Lines the copy does not have use the closest one (worklog-b5.md).
const ERROR_COPY: Record<ContactField, Partial<Record<ContactFieldCode, string>>> = {
  name: { missing: "3.name-missing", too_long: "3.name-missing", invalid: "3.name-missing" },
  email: { missing: "3.email-missing", invalid: "3.email-not-valid", too_long: "3.email-not-valid" },
  company: { too_long: "3.error-summary-text", missing: "3.error-summary-text", invalid: "3.error-summary-text" },
  topic: { missing: "3.option-not-chosen", invalid: "3.option-not-chosen", too_long: "3.option-not-chosen" },
  message: { too_long: "3.message-too-long", missing: "3.message-too-long", invalid: "3.message-too-long" },
};

const fieldId = (f: ContactField) => `f-${f}`;
const errorId = (f: ContactField) => `f-${f}-error`;
const describedBy = (...ids: (string | null | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

// T10 Contact. Works without scripts (plain POST, errors rendered by the server); with scripts the same endpoint
// answers JSON and the same state renders here.
export function Contact({ g, crumbs, d, form }: { g: GlobalData; crumbs: Crumb[] | null; d: ContactData; form: ContactFormState }) {
  const paths = usePaths();
  const locale = useLocale();
  const c = d.copy;
  const [state, setState] = useState(form);
  const [sending, setSending] = useState(false);
  const [round, setRound] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const max = new Intl.NumberFormat(locale === "nl" ? "nl-NL" : "en-GB").format(CONTACT_LIMITS.message);

  const errorCopy = (f: ContactField, code: ContactFieldCode | undefined) => {
    const key = code ? ERROR_COPY[f][code] : undefined;
    return key ? fill(c[key], { max }) : undefined;
  };
  const failed = CONTACT_FIELDS.filter((f) => state.errors[f]);
  const hasAlert = failed.length > 0 || state.formError !== null;

  // After a refused send with scripts on, move focus to the message box, as the server render does with autofocus.
  useEffect(() => {
    if (round > 0 && hasAlert) alertRef.current?.focus();
  }, [round, hasAlert]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    let next: ContactFormState = { ...state, errors: {}, formError: "send_failed" };
    try {
      const res = await fetch(paths.contact, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(new FormData(e.currentTarget) as unknown as Record<string, string>),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; redirect?: string; token?: string; error?: { fields?: ContactFieldErrors } } | null;
      if (res.ok && json?.ok && typeof json.redirect === "string" && json.redirect.startsWith("/") && !json.redirect.startsWith("//")) {
        window.location.assign(json.redirect);
        return;
      }
      const fields = json?.error?.fields;
      next = { ...state, token: json?.token ?? state.token, errors: fields ?? {}, formError: fields ? null : "send_failed" };
    } catch {
      // Network failure: the copy's "Sending failed" line.
    }
    setState(next);
    setSending(false);
    setRound((r) => r + 1);
  }

  const countries: { code: string; name: string; cities: string[] }[] = [];
  for (const l of d.locations) {
    let group = countries.find((x) => x.code === l.countryCode);
    if (!group) countries.push((group = { code: l.countryCode, name: l.country, cities: [] }));
    group.cities.push(l.displayName);
  }

  const err = (f: ContactField) =>
    state.errors[f] ? (
      <p className="v2-err" id={errorId(f)}>
        <Copy c={errorCopy(f, state.errors[f])} />
      </p>
    ) : null;
  const invalid = (f: ContactField) => (state.errors[f] ? true : undefined);
  const v = state.values;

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
            {hasAlert ? (
              <div className="v2-alert" id="f-alert" ref={alertRef} tabIndex={-1} autoFocus aria-labelledby={failed.length ? "f-alert-h" : undefined}>
                {failed.length ? (
                  <>
                    <h2 id="f-alert-h">
                      <Copy c={c["3.error-summary-heading-shown-above-the-form-after-a-failed-submit"]} />
                    </h2>
                    <p>
                      <Copy c={c["3.error-summary-text"]} />
                    </p>
                    <ul>
                      {failed.map((f) => (
                        <li key={f}>
                          <a href={`#${fieldId(f)}`}>
                            <Copy c={errorCopy(f, state.errors[f])} />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>
                    <Copy c={c["3.sending-failed"]} link={c["3.sending-failed-email-link"]} linkClass="v2-link" />
                  </p>
                )}
              </div>
            ) : null}
            <form
              className="v2-form"
              method="post"
              action={paths.contact}
              aria-label={c["2.form-name"]?.text}
              aria-describedby={hasAlert ? "f-alert" : undefined}
              onSubmit={onSubmit}
              style={{ marginTop: 40 }}
            >
              <p className="note">
                <Copy c={c["2.required-fields-note"]} />
              </p>
              <input type="hidden" name="token" value={state.token} />
              <div className="v2-hp" aria-hidden="true">
                <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-1-label"]} htmlFor="f-name" />
                <input className="v2-input" id="f-name" name="name" type="text" autoComplete="name" required maxLength={CONTACT_LIMITS.name} defaultValue={v.name} aria-invalid={invalid("name")} aria-describedby={describedBy(state.errors.name && errorId("name"))} />
                {err("name")}
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-2-label"]} htmlFor="f-email" />
                <input className="v2-input" id="f-email" name="email" type="email" autoComplete="email" required maxLength={CONTACT_LIMITS.email} defaultValue={v.email} aria-invalid={invalid("email")} aria-describedby={describedBy(state.errors.email && errorId("email"))} />
                {err("email")}
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-3-label"]} htmlFor="f-company" />
                <input className="v2-input" id="f-company" name="company" type="text" autoComplete="organization" maxLength={CONTACT_LIMITS.company} defaultValue={v.company} aria-invalid={invalid("company")} aria-describedby={describedBy(state.errors.company && errorId("company"))} />
                {err("company")}
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-4-label"]} htmlFor="f-topic" />
                <select className="v2-input" id="f-topic" name="topic" required defaultValue={v.topic} aria-invalid={invalid("topic")} aria-describedby={describedBy(state.errors.topic && errorId("topic"))}>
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
                {err("topic")}
              </div>
              <div className="v2-field">
                <FieldLabel c={c["2.field-5-label"]} htmlFor="f-message" />
                <p className="help" id="f-message-help">
                  <Copy c={c["2.field-5-helper-text"]} />
                </p>
                <textarea className="v2-input" id="f-message" name="message" maxLength={CONTACT_LIMITS.message} defaultValue={v.message} aria-invalid={invalid("message")} aria-describedby={describedBy("f-message-help", state.errors.message && errorId("message"))} />
                {err("message")}
              </div>
              <p className="privacy">
                <Copy c={c["2.privacy-line"]} link={c["2.privacy-link"]} linkClass="v2-link" />
              </p>
              <button className="v2-btn" type="submit" aria-disabled={sending || undefined}>
                <Copy c={sending ? c["2.submit-button-while-sending"] : c["2.submit-button"]} /> <ArrowRight />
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
