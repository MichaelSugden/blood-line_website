# Voice guide | Bloodline Group website

English copy round 1, 2026-12-15. These are the rules the copy in this folder follows. The Dutch round uses the same rules
plus section 4. Brand voice from the brief (section 6): warm, direct, honest, confident, collaborative, taken from the
current copy ("treat clients like family", "no nonsense, no politics", "a partner, not a vendor") and to be confirmed by
the client.

## 1. File conventions

1.1 **Shippable lines.** Every line that ships has the form `- [field] Element (tag): text`. Everything after `): ` is the
exact text, nothing else. `field` is `fixed` for page copy or the content-type field it fills (`CT1.intro`, `CT4.tagline`),
so the builder can map each string to a field or a template one to one. `tag` is the HTML element or attribute.

1.2 **Placeholders.** `{name}` is a value the template inserts (a label name, a year, a city). `[CONFIRM: ...]` holds a
figure or commitment from the current site that must not be published until the client confirms it (register item 9). It
never renders with its brackets. Every line with a `[CONFIRM: ...]` has a sibling line marked "if not confirmed" that ships
instead, so nobody has to invent a value to fill the gap. The full list is in `worklog.md`, section 4.

1.3 **Notes.** A line that starts with `>` is a note for the developer and never ships. A string that ships but starts like
a quotation (the Indeed mailing) is written as a labelled shippable line, never as a `>` line, so `>` means one thing only.

1.4 **Conditional lines.** "only when", "only while" or "shown when" in the element name says when a line renders.
"Option A" and "Option B" mean one of the two ships.

1.5 **Page header.** Every page file starts with the same block in the same order: Page ID, Template, URL, Primary
keyword, Secondary keywords used, Title (with its character count), Meta description (with its count), Status. Counts are
measured by script (`worklog.md`, section 5), never typed by hand.

1.6 **Tables in notes** use `|-|` as the separator row, so the double hyphen never appears in these files.

## 2. Voice rules

2.1 **Close, not corporate.** Short sentences, plain words, a human tone.
- Do: "You don't hire five agencies. You work with one connected team."
- Don't: "We leverage a synergistic ecosystem of best-in-class partners."

2.2 **"We" and "you".** "We" is the group, "you" is the reader. The reader's business is "your business", never "the
client" in published copy.
- Do: "Tell us what you want to achieve and what is getting in the way."
- Don't: "Clients can submit their requirements via the form."

2.3 **The group speaks as "we"; the labels are "they".** On About, Home and the service pages, each label is described in
the third person ("Aspen Digital combines deep search expertise..."), because "we" on the group's page means the group. A
label's lead reviews its own section.
- Do: "The team at vandenbusken dives deep into a brand's why."
- Don't: "At vandenbusken, we dive deep..." on the group's About page.

2.4 **British spelling.** optimise, organisation, specialised, centred, recognisable, programme. V2's "specialized" is now
"specialised".

2.5 **Sentence case** for headings, buttons, links and labels. Proper names keep their own form: service names as CT1
holds them ("Performance & Digital Marketing"), label names as the labels write them ("vandenbusken" in lower case, so no
sentence starts with it), client campaign names (BEEF MODE).

2.6 **No serial comma.** "strategy, creativity, performance and production".

2.7 **"&" only inside names** (service names, discipline lines on label cards). Everywhere else write "and", including
process step titles ("Audit and analysis").

2.8 **House word list.** Not used anywhere in published copy:
- Hype: seamless, cutting-edge, world-class, best-in-class, game-changer, revolutionary, unlock, leverage, synergy,
  unquestionable, masterclass, "solutions" as a filler noun.
- Four words reserved by the house writing rules are not used in copy at all; the lint holds the list. Where one would
  have fitted, write "set-up" or "approach", or "meeting" or "workshop".
- Booking words: "book", "booking", "schedule a call", "calendar", "meeting confirmation". The call to action is "Get in
  touch" or "Contact us" (developer decision 2026-12-15).
- One exception, ruled in `worklog.md` D9: the Bloodline Apps tagline and description keep the label's own name for its
  automation service, on exactly those lines.

2.9 **Claims are evidenced or removed.** A claim about the group or a client stays only if the current site makes it and a
label lead can confirm it. Superlatives without a source are softened ("one of the biggest influencers" becomes "a
well-known Dutch fitness influencer"). Forecasts are not stated as results. Facts that have expired are dropped (a planned
2024 opening).
- Do: "The simpler flow is designed to raise adoption."
- Don't: "This will drive up adoption rates."

2.10 **Figures.** No new figure is written. Every figure from the current site sits inside `[CONFIRM: ...]` with a fallback
line (1.2). Counts of named things ("three domains", the five labels) and technical identifiers (301, 404, 410, GA4) are not
business figures. Money is written "EUR 4,080" in these files; the builder may render the euro sign.

2.11 **Punctuation.** No em dash, and no spaced en dash, spaced hyphen or double hyphen in its place: use a comma, colon,
full stop or parentheses, then reread the sentence for one clear reading. Title separator `|`. Straight quotes and
apostrophes only. Ellipsis as three full stops, only where the source uses one (the Indeed mailing) or for a busy state
("Sending...").

2.12 **Calls to action.** One verb-led phrase, true for what happens next.
- Header and drawer: "Get in touch". Closing block: "Contact us". Form: "Start the conversation".
- No page promises a calendar, a booked slot or a confirmation email.

2.13 **Microcopy.** Error messages say what to do ("Enter your email address."), never blame ("You entered an invalid
email"). A failure message is true for every cause that can trigger it. Labels and helper text state nothing the business
has not confirmed.

2.14 **Alt text.** Describes what the image shows, 125 characters or fewer, no "image of". Decorative images (label logos
inside a card the heading names, case card images) get an empty alt. Client logos use the client name; the site logo is
"Bloodline".

2.15 **Keywords.** The primary keyword appears once in the H1, the first paragraph or the first H2, in a sentence a
person would say. Never stuffed: on Case studies the phrase stays in the title and description only.

## 3. Checks run on every file

The writing lint in `worklog.md` section 5 checks: em dash, en dash, spaced hyphen inside text, double hyphen, curly
quotes, any character outside plain ASCII, the house writing-rule words (2.8), hype words, booking words on shippable
lines, and a floor (the header, drawer and closing block must still carry "Get in touch"). It is proved with a known-bad
fixture before each run.

## 4. Notes for the Dutch round

4.1 **"je"**, never "u" (developer, 2026-12-15). "jouw" for emphasis only.

4.2 **Accents.** Dutch needs accented letters in a few places: "een" with an acute accent on both e's where it means
"one" and the stress matters (as in "one team"), and a diaeresis in words such as "ideeen". The plain-text check allows
only those Dutch letters in Dutch files; it stays strict on English files.

4.3 **Search terms are Dutch originals.** The NIBC case restores "spaarrente", "spaarrekening" and "spaarrekening openen";
the English file translated them. SEA stays "SEA" in Dutch.

4.4 **Names do not translate.** Service names get an agreed Dutch form once, used everywhere (form options included);
label names, BEEF MODE and client names stay as they are.

4.5 **Same rules.** No em dash, straight quotes, no serial comma, sentence case, the same house word list (Dutch forms:
"naadloos", "baanbrekend", "boek", "agenda").

4.6 **Length.** Dutch runs longer. Re-measure every V2 string flagged in `worklog.md` section 8 in Dutch before handover.

4.7 **Post B2** ("verschil SEO en SEA") is written in this round, Dutch only.

## 5. Dutch round 1 (2026-12-18)

Rules settled while writing the Dutch files in `nl/`. Section 4 still applies; this section adds to it.

5.1 **Service names.** One Dutch name per service, used as the H1, in every list, link and post card, and one short form
for the contact form. Sentence case after the first word, "&" kept where the English has it.

| English name | Dutch name (H1 and lists) | Form option |
|-|-|-|
| Strategic Growth & Brand Strategy | Strategische groei & merkstrategie | Merkstrategie |
| Performance & Digital Marketing | Performance & digitale marketing | Performance marketing |
| Content & Creative Production | Content & creatieve productie | Contentcreatie |
| Technology, Data & Conversion | Technologie, data & conversie | Technologie, data en conversie |
| Flexible Development & Offshore Delivery | Flexibele ontwikkeling & offshore delivery | Offshore development |
| Collaborative Consulting | Marketingadvies & regie (proposal, open question N1) | Marketingadvies |

The other two form options are "Full service" and "Anders". "Full service" stays in English: it is the term Dutch
buyers search for.

5.2 **Calls to action.** "Get in touch" is "Neem contact op" on every surface (header, drawer, closing eyebrow and second
button). "Contact us" as a primary button becomes "Stuur ons een bericht", so the two closing buttons differ. The form
button is "Start het gesprek". Nothing promises a call, a date or a reply time, except the one confirmed line on the
thank-you page.

5.3 **Navigation labels.** Home, Diensten, Cases, Over ons, Team, Contact (the strategy's proposals, confirmed). Footer
headings: Juridisch, Snel naar, Contact.

5.4 **Numbers, money, dates and time.** Decimal comma (60,5%), thousands with a full stop (7.000.000), money as "EUR 4.080"
(the builder may show the euro sign), dates as "15 januari 2027" (month in lower case), time as "9.00 tot 17.00 uur".
"Over" before a figure is "meer dan". The lint flags an English thousands comma, a one-digit decimal point and a clock
colon.

5.5 **Accents.** The Dutch files may use only these letters outside plain ASCII, by code point: U+00E9, U+00E8, U+00EB,
U+00EF, U+00F6, U+00FC, U+00C9, U+00CB, U+00CF, U+00D6, U+00E1, U+00F3, U+00FA, U+00EA. "Een" carries acute accents only
where it means "one" and the stress matters. English files and this guide stay plain ASCII.

5.6 **House words in Dutch.** Besides the English list: the Dutch singular and plural of each reserved word in 2.8; the
hype words naadloos, baanbrekend, revolutionair, wereldklasse, synergie, ongeevenaard (with its diaeresis), onovertroffen;
the booking words boek (any form), geboekt, agenda, kalender, inplannen, ingepland, afspraak. "Toonaangevend" is allowed
where a client is described, as in the ForaVida case.

5.7 **Labels in the third person.** On About, a label is "het team" or "het", because "we" on the group's pages means the
group. Taglines and descriptions keep the label's own wording, including the Bloodline Apps lines named in D9.

5.8 **Links to pages with no Dutch version.** A Dutch page links only to Dutch URLs. A link whose only target is an English
page (post B3) is left out of the Dutch file and logged, not pointed at the English page.

5.9 **Quoted client material.** A translated quotation (the Indeed mailing) is marked as a translation until the client
sends the original text; if the original uses "u", the quotation keeps it.
