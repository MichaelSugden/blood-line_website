# Contact | English copy

- Page ID: P21
- Template: T10 Contact
- URL: `/contact/`
- Primary keyword: contact Bloodline
- Secondary keywords used: specialists (blocks 1, 4)
- Title: `Contact: talk to our specialists | Bloodline` (44 characters)
- Meta description: `Tell us what you want to achieve and what is in the way. Contact Bloodline's specialist teams in the Netherlands and South Africa by form or email.` (147 characters)
- Status: English draft for approval, round 1, 2026-12-15

> Conventions: see `global.md` (top) and `voice-guide.md`, section 1. Source: current `contact.md` capture. This page also
> receives the redirected booking URL, so the intro says how to ask for a call (strategy Q2) without promising a calendar.
> The shared closing call to action does not show on this page.

## 1. Heading and intro

- [fixed] Heading (h1): Contact us
- [fixed] Lead (p): Ready to move forward with a team that feels close and works like one?
- [fixed] Intro (p): Tell us what you want to achieve and what is getting in the way. We will respond honestly and without pressure: a good conversation, and a clear next step.
- [fixed] Call line (p): Prefer to talk it through? Say so in your message, add a phone number and tell us when suits you.

> The current page set the whole intro as an H2; it is a lead and a paragraph now. "Quickly" is gone from the intro: the
> reply time is the one promise on the thank-you page, under register item 9.

## 2. Form

- [fixed] Form name (form aria-label): Contact form
- [fixed] Required fields note (p): Fields marked * are required.
- [fixed] Field 1 label (label): Name *
- [fixed] Field 2 label (label): Email *
- [fixed] Field 3 label (label): Company
- [fixed] Field 4 label (label): What are you looking for? *
- [fixed] Field 4 first option, not selectable (option): Choose an option
- [CT1.form_option_label] Field 4 option 1 (option): Brand strategy
- [CT1.form_option_label] Field 4 option 2 (option): Performance marketing
- [CT1.form_option_label] Field 4 option 3 (option): Content production
- [CT1.form_option_label] Field 4 option 4 (option): Technology, data and conversion
- [CT1.form_option_label] Field 4 option 5 (option): Offshore development
- [CT1.form_option_label] Field 4 option 6 (option): Marketing consultancy
- [fixed] Field 4 option 7 (option): Full service
- [fixed] Field 4 option 8 (option): Other
- [fixed] Field 5 label (label): Message
- [fixed] Field 5 helper text (p): What do you want to achieve, and what is in the way?
- [fixed] Privacy line (p): We use the details you send to reply to your message. Read how we handle personal data in our privacy policy.
- [fixed] Privacy link, to /privacy-policy/ (a): privacy policy
- [fixed] Submit button (button): Start the conversation
- [fixed] Submit button while sending (button): Sending...

> Labels sit above the fields and stay visible; placeholders are not used as labels (the current form used them as such).
> The `*` is marked `aria-hidden` and each required field carries `required`, so the asterisk is visual only. Options 1 to 6
> come from CT1 in the service order (strategy Q6 maps the current options: Strategic Growth to Brand strategy, Performance
> Marketing to Performance marketing, Content Creation to Content production, Web Development to Technology, data and
> conversion). With `?service=<slug>` in the address, the matching option is selected. The Message field is optional, as on
> the current form (open question C7). The privacy line is a draft until the client's privacy text arrives (register item 10):
> it claims only that the details are used to reply.

## 3. Form messages

- [fixed] Error summary heading, shown above the form after a failed submit (h2): Please check the form
- [fixed] Error summary text (p): Some fields need your attention. Each one is marked below.
- [fixed] Name missing (p): Enter your name.
- [fixed] Email missing (p): Enter your email address.
- [fixed] Email not valid (p): Enter an email address in the format name@example.com.
- [fixed] Option not chosen (p): Choose what you are looking for.
- [fixed] Message too long (p): Your message is too long. Shorten it to {max} characters or fewer.
- [fixed] Sending failed (p): Your message could not be sent. Please try again, or email us at info@bloodline.agency.
- [fixed] Sending failed, email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency

> Each field message sits under its field and is linked with `aria-describedby`; the summary links to each field. "Sending
> failed" is the only server-side message: it is true for every failure (network, server error, spam check), so it never
> tells a spam sender why it was refused. Everything typed stays in the form after any error. On success the browser goes
> to `/thank-you/`; there is no in-page success message. `{max}` is the field limit the builder sets.

## 4. Locations

- [fixed] Section heading (h2): Locations
- [CT7.country] Country group heading (h3): {country}
- [CT7.display_name] City (li): {display name}

> Order: Netherlands (Amsterdam, Hilversum), Spain (Valencia), South Africa (Cape Town, George, East London, Gqeberha). The
> display name for Gqeberha is "Gqeberha (Port Elizabeth)", as on the current page, because many visitors still know the
> old name. Countries come from CT7, so Valencia sits under Spain here (Home groups by region, strategy Q26).

## 5. Email and office hours

- [fixed] Section heading (h2): Email us
- [fixed] Email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency
- [fixed] Office hours (p): [CONFIRM: Monday to Friday, 9:00 to 17:00]

> Office hours: the same line as the footer, with the same time zone question (`worklog.md`, open question C3). Until
> confirmed, the line is left out and the email link stays.
