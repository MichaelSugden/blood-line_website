# Home | English copy

- Page ID: P01
- Template: T01 Home
- URL: `/`
- Primary keyword: full service marketing agency
- Secondary keywords used: integrated (block 3), Netherlands and South Africa (meta description), Bloodline Group (block 1)
- Title: `Full-service marketing, one team of specialists | Bloodline` (59 characters)
- Meta description: `Bloodline is a group of specialist agencies working as one team on brand, performance, content and tech for brands in the Netherlands and South Africa.` (151 characters)
- Status: English draft for approval, round 1, 2026-12-15

> Conventions: see `global.md` (top) and `voice-guide.md`, section 1. Source: approved mockup V2 (`single.html`, `v2` ids).
> Every change to a V2 string is listed in section 11 with the V2 text, so the approval of V2 is not reopened silently.
> Fit of every changed string in the V2 slots: `worklog.md`, section 8.

## 1. Hero

- [fixed] Eyebrow (p): Bloodline Group
- [fixed] Heading (h1): One team of specialists, connected by one Bloodline.
- [fixed] Intro (p): We help ambitious brands grow through strategy, creativity, marketing and technology, with one point of contact and a team that works like a family.
- [fixed] Chip 1, anchor #labels (a): Our labels
- [fixed] Chip 2, anchor #cases (a): Case studies
- [fixed] Button, to /contact/ (a.v2-btn): Connect with our team
- [fixed] Link, anchor #family (a): Get to know us

> The accent word in the H1 is "Bloodline." as in V2.

## 2. Family (id="family")

- [fixed] Eyebrow (p): One family, two continents
- [fixed] Heading (h2): Meet the team behind the Bloodline
- [fixed] Intro (p): We are a connected family of specialists, active across Europe and Africa. Our labels each bring their own expertise, team and culture, and we collaborate as one dedicated team.
- [fixed] Link, to /about-us/meet-the-team/ (a): Meet the team
- [CT7.region] Card 1 tag (p): 01 / Europe
- [CT7.country] Card 1 heading (h3): Netherlands, Spain
- [CT7.city] Card 1 cities (p): Amsterdam, Hilversum and Valencia
- [fixed] Card 1 image alt (img alt): Canal houses in Amsterdam at sunset
- [CT7.region] Card 2 tag (p): 02 / Africa
- [CT7.country] Card 2 heading (h3): South Africa
- [CT7.city] Card 2 cities (p): Cape Town, George, East London and Gqeberha
- [fixed] Card 2 image alt (img alt): Cape Town and Table Mountain from the air

> Fix N5 (strategy Q26): V2 put Valencia under the heading "Netherlands". The heading now names the countries of the card's
> locations, so it is generated from CT7 (countries of the region, joined with commas like the label badges) and cannot
> drift again. "(Spain)" after Valencia is no longer needed. The tag keeps "Europe", which is the CT7 region. The cities
> line joins CT7 city names with commas and a final "and". "Netherlands and Spain" was measured first: it took two lines
> beside a one-line "South Africa" at 901 to 960px, where the cards sit side by side; "Netherlands, Spain" stays on one line
> there and wraps only at 360 to 380px, where the cards are stacked (`worklog.md` section 8).

## 3. Why we exist

- [fixed] Eyebrow (p): Why we exist
- [fixed] Heading (h2): Built for integrated challenges
- [fixed] Lead (p.lead): Growth is complex today: channels shift fast, technology keeps evolving and expectations keep rising. That is exactly why we work as Bloodline, a connected family of specialists built for integrated challenges.
- [fixed] Paragraph 2 (p): Instead of pushing everything through one agency, or splitting the work across separate agencies that never fully align, we bring depth and speed together.
- [fixed] Paragraph 3 (p): Our labels work as one dedicated team on your challenge, grounded in trust, honesty and shared ownership. You get clear direction, strong ideas and execution that holds up at every touchpoint.
- [fixed] Optional link line, only if SEO-Q14 is approved (p): See how the disciplines fit together in our services.
- [fixed] Optional link text, to /services/ (a): our services

> The optional line adds the text link from Home to the services overview that SEO-Q14 proposes. It changes the approved
> design, so it ships only with the developer's yes; deleting both optional lines restores V2's structure.

## 4. Why choose Bloodline

- [fixed] Heading (h2): Why choose Bloodline
- [fixed] Step 1 number (span, aria-hidden): 01
- [fixed] Step 1 title (h3): Direct access, no handovers
- [fixed] Step 1 text (p): One strategic partner, one accountable team
- [fixed] Step 2 number (span, aria-hidden): 02
- [fixed] Step 2 title (h3): True expertise in every discipline
- [fixed] Step 2 text (p): Specialist depth across brand, creative, performance, digital and production
- [fixed] Step 3 number (span, aria-hidden): 03
- [fixed] Step 3 title (h3): Experience at every stage
- [fixed] Step 3 text (p): Senior involvement from day one
- [fixed] Step 4 number (span, aria-hidden): 04
- [fixed] Step 4 title (h3): Built to last, built for results
- [fixed] Step 4 text (p): Clear priorities, measurable progress, long-term partnership

## 5. The group in numbers

- [fixed] Heading (h2): The group in numbers
- [fixed] Intro (p): Our labels each bring their own expertise, team and culture, and we collaborate as one dedicated group.
- [CT4 count] Figure 1 (b): 05
- [fixed] Figure 1 label (span): specialised labels
- [fixed] Figure 2 (b): [CONFIRM: 07]
- [fixed] Figure 2 label (span): offices in the Netherlands, Spain and South Africa
- [fixed] Figure 3 (b): [CONFIRM: 43]
- [fixed] Figure 3 label (span): specialists in one team
- [fixed] Figure 4 (b): [CONFIRM: 20+]
- [fixed] Figure 4 label (span): years of search expertise at Aspen Digital and Rank Monitor
- [fixed] Figure 5 (b): [CONFIRM: 30+]
- [fixed] Figure 5 label (span): creators at Digitl Sky

> Figure 1 counts the published labels (CT4), a structural fact of the site, so it needs no confirmation. Figures 2 to 5 do
> not render until the client confirms them (register item 9, strategy Q11); an unconfirmed figure hides with its label.
> Figure 2: are all seven locations offices? If not, the count can come from CT7 with the label "locations in the
> Netherlands, Spain and South Africa". Figure 3 can be counted from published CT5 records once item 7 arrives; today the
> records cover three labels only. Figure 5: the team export lists 23 Digitl Sky people against "30+ creators" (strategy Q11).
> With fewer than five figures, the designer sets the row in the full design stage.

## 6. Our values

- [fixed] Eyebrow (p): Our values
- [fixed] Heading (h2): How we work
- [fixed] Card 1 tag (p, aria-hidden): 01 / 05
- [fixed] Card 1 title (h3): A partner, not a vendor
- [fixed] Card 1 text (p): We don't work transactionally. We work alongside our clients as partners: we take ownership and care about the outcome and the people behind it. That means honest advice, clear expectations and doing what is right for the long term, even when that means saying no.
- [fixed] Card 2 tag (p, aria-hidden): 02 / 05
- [fixed] Card 2 title (h3): No nonsense, no politics
- [fixed] Card 2 text (p): We keep things simple. No internal politics, no inflated decks, no empty promises. Just clear plans, clear communication and work that delivers.
- [fixed] Card 3 tag (p, aria-hidden): 03 / 05
- [fixed] Card 3 title (h3): Treat clients like family
- [fixed] Card 3 text (p): We care about the people we work with. Clients never feel like just another project, and our teams are built on trust, responsibility and mutual respect. That mindset shows in how we collaborate, how we communicate and how we show up when it matters.
- [fixed] Card 4 tag (p, aria-hidden): 04 / 05
- [fixed] Card 4 title (h3): One connected team
- [fixed] Card 4 text (p): Many companies ask for integrated work but end up with fragmentation: too many interfaces, too little ownership. Bloodline's structure is built to prevent that. You get one point of contact and direct access to specialist teams who work together daily, aligned from strategy to delivery.
- [fixed] Card 5 tag (p, aria-hidden): 05 / 05
- [fixed] Card 5 title (h3): Strategy and execution
- [fixed] Card 5 text (p): Great ideas only matter when they land in the real world. We combine strategic direction, creative thinking and hands-on delivery, so every touchpoint feels consistent and every effort supports growth.

## 7. Our specialised labels (id="labels")

- [fixed] Eyebrow (p): The group
- [fixed] Heading (h2): Our specialised labels
- [CT4.discipline_line] Card tag pattern (span): {two-digit position} / {discipline line}
- [CT4.countries] Card badge (span): {countries, joined with commas}
- [CT4.name] Card heading (h3): {label name}
- [CT4.tagline] Card tagline (p): {label tagline}

Card values, in the V2 order:

- [CT4.discipline_line] Aspen Digital discipline line (span): SEO & SEA
- [CT4.countries] Aspen Digital countries (span): Netherlands
- [CT4.tagline] Aspen Digital tagline (p): Uncovering hidden potential through data
- [CT4.discipline_line] Bloodline Apps discipline line (span): UX/UI Design
- [CT4.countries] Bloodline Apps countries (span): South Africa, Netherlands
- [CT4.tagline] Bloodline Apps tagline (p): Focus on human-centred design and AI
- [CT4.discipline_line] Digitl Sky discipline line (span): Content
- [CT4.countries] Digitl Sky countries (span): South Africa
- [CT4.tagline] Digitl Sky tagline (p): Data and insights turned into high-performing storytelling
- [CT4.discipline_line] vandenbusken discipline line (span): Strategy & Brand
- [CT4.countries] vandenbusken countries (span): Netherlands
- [CT4.tagline] vandenbusken tagline (p): Strategic growth focusing on pragmatic campaigns
- [CT4.discipline_line] Rank Monitor discipline line (span): SEO & Data
- [CT4.countries] Rank Monitor countries (span): Netherlands, Spain, South Africa
- [CT4.tagline] Rank Monitor tagline (p): Search data and competitive insight

> Logo alt is empty: the card heading names the label (defect 8 rule). The five taglines are pairwise different (defect 5). Rank Monitor's tagline is V2's and has no source on the current site:
> Rank Monitor's lead confirms or replaces it (strategy Q10). Digitl Sky's discipline line was "Content" on the home card and
> "Content Creation & Performance Marketing" on About; CT4 has one discipline line, so both read "Content", the approved V2
> value. "Content & Performance" was measured and does not fit: the tag cannot wrap, and it runs past the card edge at 710 to
> 750px and 1181 to 1220px (`worklog.md` section 8, open question C8). The About description names performance marketing,
> so nothing is lost there. Digitl Sky's lead confirms. Bloodline Apps' tagline is the label's own line
> about its service and is kept as written (see `worklog.md`, decision D9). Card links: Q7 (default: the label's own site).

## 8. Case studies (id="cases")

- [fixed] Eyebrow (p): Case studies
- [fixed] Heading (h2): Built for long-term partnerships
- [CT6.client_name] Client logo alt (img alt): {client name}
- [CT2.client_name] Case card client (p): {client name}
- [CT2.card_title] Case card title (h3): {card title}
- [CT1.name] Case card discipline (p): {primary discipline name}

> Case card images have an empty alt: the card title is the link text. Logos: only CT6 records with "show on Home" and permission confirmed (register item 8, Q22). Cards: CT2 records with "show
> on Home" (Q23; V2 shows six of seven, Indeed not shown). Card titles are in each `case-<client>.md` file. V2's Woonenzo card
> title carried two unconfirmed euro amounts; every card title now follows one pattern (what changed, no figures).

## 9. About Bloodline Group statement

- [fixed] Heading styled as eyebrow (h2): About Bloodline Group
- [fixed] Statement (p.stmt): Bloodline is built on a simple truth: we are connected by more than work.
- [fixed] Column 1 (p): We are a family of specialists, shaped by shared values and a mindset of trust, honesty and collective ambition. Our labels each bring their own expertise, team and culture, and we collaborate as one dedicated group.
- [fixed] Column 2 (p): You get a full-service marketing agency with specialist depth and speed, and a relationship that stays personal and close.

> The accent phrase in the statement is "connected by more than work." as in V2. Column 2 carries the primary keyword in the
> one place on Home where it reads naturally.

## 10. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.

## 11. Changes to approved V2 strings

> | Block | V2 text | Now | Why |
> |-|-|-|-|
> | Header, drawer | Book a call | Get in touch | Developer decision 2026-12-15 (no booking) |
> | Closing | Book a meeting | Get in touch | Same decision; see open question C1 |
> | Header, footer | Case Studies; Privacy Policy | Case studies; Privacy policy | Sentence case like every other item |
> | 1 Intro | "...one point of contact, and a team..." | comma removed | A comma before "and" in a pair split it |
> | 2 Card 1 | Netherlands / "Amsterdam, Hilversum and Valencia (Spain)" | Netherlands, Spain / "Amsterdam, Hilversum and Valencia" | Fix N5, Q26 |
> | 3 Lead | "Nowadays growth is complex, channels shift fast, ..." | "Growth is complex today: channels shift fast, ..." | The list explains the claim, so it follows a colon |
> | 3 Lead | "we respond as Bloodline" | "we work as Bloodline" | Plainer verb |
> | 3 Para 3 | "for your challenge", "in every touchpoint" | "on your challenge", "at every touchpoint" | Idiom |
> | 5, 7 | specialized | specialised | British spelling, site-wide (voice guide 2.4) |
> | 6 Card 1 | "as partners, by taking ownership, and caring about the outcome, and the people behind it" | "as partners: we take ownership and care about the outcome and the people behind it" | One clear reading |
> | 6 Cards 2 to 5 | serial commas before "and" | removed | House style, no serial comma (voice guide 2.6) |
> | 6 Card 4 | "fragmentation. Too many interfaces, too little ownership." | colon instead of the full stop | The fragment explains the word before it |
> | 7 Taglines | Bloodline Apps tagline ended in a full stop; "high performing" | no full stop; "high-performing" | Consistent with the other four; compound adjective |
> | 7 Digitl Sky | Content on Home; Content Creation & Performance Marketing on About | Content on both | One CT4 value; the longer line does not fit the tag |
> | 8 Case titles | six V2 card titles | new titles, one pattern | Defect 10; no unconfirmed figures on Home |
> | 9 Statement | "a simple truth; we are" | "a simple truth: we are" | A colon introduces the truth |
> | 9 Column 2 | "That combination gives clients depth and speed, while keeping the relationship personal and close." | rewritten with the primary keyword | SEO: no other natural home on the page |
> | 5 Figures | 07, 43, 20+, 30+ | inside `[CONFIRM: ...]` | Register item 9 |
