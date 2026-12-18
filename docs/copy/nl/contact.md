# Contact | Dutch copy

- Page ID: P21
- Template: T10 Contact
- URL: `/nl/contact/`
- Primary keyword: contact Bloodline nl (reads "contact" and "Bloodline" on the page)
- Secondary keywords used: specialisten (blocks 1, 4)
- Title: `Contact: praat met onze specialisten | Bloodline` (48 characters)
- Meta description: `Vertel ons wat je wilt bereiken en wat je tegenhoudt. Neem contact op met de specialisten van Bloodline in Nederland en Zuid-Afrika.` (132 characters)
- Status: Dutch draft for approval, round 1, 2026-12-18
- Source: contact.md md5 ed67ee4c446228a69f447c0525eb0eae

> Conventions: see `global.md` (top). As in English, the intro says how to ask for a call without promising a calendar,
> and the shared closing call to action does not show on this page. The service options use the Dutch form names from
> the service files (`../voice-guide.md` section 5).

## 1. Heading and intro

- [fixed] Heading (h1): Neem contact op
- [fixed] Lead (p): Klaar om verder te gaan met een team dat dichtbij voelt en als één team werkt?
- [fixed] Intro (p): Vertel ons wat je wilt bereiken en wat je daarbij tegenhoudt. We reageren eerlijk en zonder druk: een goed gesprek en een duidelijke volgende stap.
- [fixed] Call line (p): Bespreek je het liever telefonisch? Zet dat in je bericht, met je telefoonnummer en wanneer het je uitkomt.

## 2. Form

- [fixed] Form name (form aria-label): Contactformulier
- [fixed] Required fields note (p): Velden met een * zijn verplicht.
- [fixed] Field 1 label (label): Naam *
- [fixed] Field 2 label (label): E-mail *
- [fixed] Field 3 label (label): Bedrijf
- [fixed] Field 4 label (label): Waar ben je naar op zoek? *
- [fixed] Field 4 first option, not selectable (option): Kies een optie
- [CT1.form_option_label] Field 4 option 1 (option): Merkstrategie
- [CT1.form_option_label] Field 4 option 2 (option): Performance marketing
- [CT1.form_option_label] Field 4 option 3 (option): Contentcreatie
- [CT1.form_option_label] Field 4 option 4 (option): Technologie, data en conversie
- [CT1.form_option_label] Field 4 option 5 (option): Offshore development
- [CT1.form_option_label] Field 4 option 6 (option): Marketingadvies
- [fixed] Field 4 option 7 (option): Full service
- [fixed] Field 4 option 8 (option): Anders
- [fixed] Field 5 label (label): Bericht
- [fixed] Field 5 helper text (p): Wat wil je bereiken, en wat staat je daarbij in de weg?
- [fixed] Privacy line (p): We gebruiken de gegevens die je stuurt om op je bericht te reageren. Lees in ons privacybeleid hoe we met persoonsgegevens omgaan.
- [fixed] Privacy link, to /nl/privacybeleid/ (a): privacybeleid
- [fixed] Submit button (button): Start het gesprek
- [fixed] Submit button while sending (button): Bezig met verzenden...

> Options 1 to 6 equal the Dutch form option on each service page, in the service order. "Full service" stays as it is:
> it is the Dutch market's own term (keyword map, P01 nl). The option values the form sends stay the service slugs, so the
> stored enquiry reads the same in both languages (N4). The privacy line carries the same limit as in English (register
> item 10).

## 3. Form messages

- [fixed] Error summary heading, shown above the form after a failed submit (h2): Controleer het formulier
- [fixed] Error summary text (p): Een aantal velden heeft je aandacht nodig. Je ziet ze hieronder gemarkeerd.
- [fixed] Name missing (p): Vul je naam in.
- [fixed] Email missing (p): Vul je e-mailadres in.
- [fixed] Email not valid (p): Vul een e-mailadres in zoals naam@example.com.
- [fixed] Option not chosen (p): Kies waar je naar op zoek bent.
- [fixed] Message too long (p): Je bericht is te lang. Maak het korter, tot maximaal {max} tekens.
- [fixed] Sending failed (p): Je bericht kon niet worden verstuurd. Probeer het opnieuw, of mail ons op info@bloodline.agency.
- [fixed] Sending failed, email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency

> The example address keeps the reserved domain example.com, so it never points at a real Dutch domain. On success the
> browser goes to `/nl/bedankt/`.

## 4. Locations

- [fixed] Section heading (h2): Locaties
- [CT7.country] Country group heading (h3): {country}
- [CT7.display_name] City (li): {display name}

> Dutch values from CT7 (N5): Nederland (Amsterdam, Hilversum), Spanje (Valencia), Zuid-Afrika (Kaapstad, George, East
> London, Gqeberha). Display name for Gqeberha: "Gqeberha (Port Elizabeth)", as in English.

## 5. Email and office hours

- [fixed] Section heading (h2): Mail ons
- [fixed] Email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency
- [fixed] Office hours (p): [CONFIRM: Maandag tot en met vrijdag, 9.00 tot 17.00 uur]

> Office hours: the same line as the Dutch footer, with the same time zone question as in English (C3). Until confirmed,
> the line is left out and the email link stays.
