// Contact form limits and codes (api-design.md section 3, data-model.md 4.15). No Zod here, so the page can import it.

export const CONTACT_LIMITS = { name: 120, emailMin: 3, email: 254, company: 160, message: 5000 } as const;

// Topic values besides the service keys.
export const CONTACT_FIXED_TOPICS = ["full-service", "other"] as const;

export const CONTACT_FIELDS = ["name", "email", "company", "topic", "message"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

// Field error codes; the page maps each to a copy line.
export type ContactFieldCode = "missing" | "invalid" | "too_long";
export type ContactFieldErrors = Partial<Record<ContactField, ContactFieldCode>>;

// Form level codes. Both show the copy's "Sending failed" line, so a refused sender never learns why.
export type ContactFormCode = "send_failed" | "rate_limited";

export type ContactValues = Record<ContactField, string>;

// What the contact page renders: entered values, errors and the signed form token.
export type ContactFormState = {
  values: ContactValues;
  errors: ContactFieldErrors;
  formError: ContactFormCode | null;
  token: string;
};

export const emptyContactValues = (topic = ""): ContactValues => ({ name: "", email: "", company: "", topic, message: "" });
