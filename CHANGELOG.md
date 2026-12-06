# Changelog

## 1.0

First release.

- Judgments from US federal courts (Supreme Court, all 13 Courts of Appeals, Southern District of New York), US state courts, UK courts, EU and international courts, and Commonwealth courts
- Court source switch for the US Courts of Appeals: CourtListener or GovInfo. If the chosen source fails or has had nothing new for 10 days, the other is used automatically
- SDNY: GovInfo first, then CourtListener, plus an optional docket feed filtered to opinions, judgments and decisions
- Sections by court level: Supreme courts, Appeal courts, Trial courts, International
- Front page, Latest and List views, themes (Auto, Classic, Sepia, Dark, Terminal), and export of any of the last 7 days as an HTML file
- Court feeds checked at most every 30 minutes, with no picture lookups on court websites
- Further courts can be added under Sources → Add new, from a feed address or through Google News, and are treated like the built-in courts
