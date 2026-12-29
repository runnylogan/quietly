# Quietly roadmap

Fork of Consent-O-Matic (add-on ID `consent-o-matic-fork@runnylogan`). This file is the plan and where each item stands.

Markers: `[ ]` to do, `[~]` started (say where it stands), `[x]` done,
`[-]` decided against or out of scope (say why).

## Next
- [x] **Signed, self-updating Firefox build** (26 December 2026): unlisted on AMO, released on GitHub; Jason saw 1.2.28 update itself to 1.2.29.
- [x] **Repository renamed to `quietly`** (26 December 2026): Jason saw 1.2.29 update to 1.2.30 through GitHub's redirect. Never create another repository called `Consent-O-Matic`, or the redirect stops.
- [x] Repository tidy-up (26 December 2026): README covers only the differences, tests run on GitHub, minor dependency updates.
- [~] **Reuse a saved rule on other sites with the same cookie product**: the confirmation is gone (see below); not yet seen on two real sites.
- [~] **Press a one-click "essentials only" button without asking** when every category is off; the other prompt's button now names what it will press: in 1.2.25; the unasked click is not yet seen on a real site (the one site tried asked, because a category was allowed).
- [~] **No confirmation click on reused rules** (asked by Jason, 28 December 2026, before reuse was seen on real sites): also none when replacing a site's rule, or after choosing the reject or essentials button in the "more options" prompt. Released in 1.2.33, which Jason updated to on 29 December 2026; the no-card saves not yet seen on a site. Open: a reused rule that fails, or that you delete, is saved and run again on the next visit with no card.
- [ ] Try the current build on real sites: teach, reload, reuse, "Not a banner", Back up now.
- [~] **A failed rule save now says so** (27 December 2026), on the site's page and in the editor: released in 1.2.31; not yet seen in a browser.
- [~] **A restore stops if the safety snapshot cannot be written, and a failed delete says so** (28 December 2026): released in 1.2.31; not yet seen in a browser.
- [~] **The "more options" prompt's button names what it presses** instead of "Open it" (asked by Jason, 28 December 2026): released in 1.2.31; not yet seen in a browser.
- [~] **A restore says when its settings could not be saved** (28 December 2026): released in 1.2.31; not yet seen in a browser.
- [~] **The options page says when a setting or rule list could not be saved**, and a restore that lost its settings holds the automatic backup (28 December 2026): released in 1.2.31; not yet seen in a browser.
- [x] **The "Detect unknown banners" tick box is saved on its own** (28 December 2026): in 1.2.31; Jason updated to it and saw the setting remembered.
- [~] **The toolbar badge (tick, search, cross) appears**, and the AMO validation warnings are cleared (28 December 2026; minimum Firefox now 140, 142 on Android): released in 1.2.32; the badge not yet seen in a browser.

- [x] Design critique of 22 December 2026: all recommendations applied (report button removed, popup, cards, editor, contrast); checked in Chromium only.

## Housekeeping for Jason
- [x] Old learned rules removed from the laptop (Jason, 22 December 2026).
- [ ] Upstream PR cavi-au/Consent-O-Matic#613 is still open; the `add-consentmagic` branch stays until it closes.
