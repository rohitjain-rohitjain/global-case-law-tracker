// ------------------------------------------------------------------
// Courts catalogue: where each court's judgments come from.
//
// A court with "routes" has more than one source for the same judgments.
// The page uses the source chosen under "Court source" (CourtListener or
// GovInfo) first, and switches to the other one on its own when the
// chosen source fails or has had nothing new for a while ("goes quiet").
//
// courtCatalog(sectionFor) builds the sources. sectionFor(level) decides
// which section a court's judgments sit in: Front Page puts every court in
// one "Courts" section, the courts-only page sorts them by level.
// ------------------------------------------------------------------

const CL = id => `https://www.courtlistener.com/feed/court/${id}/`;
const GI = id => `https://www.govinfo.gov/rss/uscourts-${id}.xml`;
const FCL = c => `https://caselaw.nationalarchives.gov.uk/atom.xml?court=${c}`;
// News coverage, for courts that publish no feed of their own (last 7 days)
const GNC = q => 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:7d') + '&hl=en-US&gl=US&ceid=US:en';

const QUIET_DAYS = 10;            // a source with nothing newer than this counts as quiet
const COURT_MIN_MS = 30 * 60 * 1000; // court feeds are checked at most every 30 minutes

const LEVELS = ['Supreme courts', 'Appeal courts', 'Trial courts', 'International'];

function courtCatalog(sectionFor) {
  const cl = id => ({ key: 'cl', via: 'CourtListener', url: CL(id) });
  const gi = id => ({ key: 'gi', via: 'GovInfo', url: GI(id) });
  // routed court (both sources)
  const both = (id, label, level, on = true, extra = {}) =>
    ({ url: 'court:' + id, label, section: sectionFor(level), enabled: on, routes: [cl(id), gi(id)], ...extra });
  // single feed
  const one = (url, label, level, on = true, extra = {}) => ({ url, label, section: sectionFor(level), enabled: on, ...extra });

  const circuits = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh']
    .map((n, i) => both('ca' + (i + 1), n + ' Circuit', 'Appeal courts'));

  const states = [
    ['Supreme Court of Alabama','ala'],['Alaska Supreme Court','alaska'],['Arizona Supreme Court','ariz'],['Arkansas Supreme Court','ark'],
    ['Supreme Court of California','cal'],['Colorado Supreme Court','colo'],['Connecticut Supreme Court','conn'],['Delaware Supreme Court','del'],
    ['District of Columbia Court of Appeals','dc'],['Supreme Court of Florida','fla'],['Supreme Court of Georgia','ga'],['Supreme Court of Hawaii','haw'],
    ['Idaho Supreme Court','idaho'],['Illinois Supreme Court','ill'],['Indiana Supreme Court','ind'],['Iowa Supreme Court','iowa'],
    ['Kansas Supreme Court','kan'],['Kentucky Supreme Court','ky'],['Louisiana Supreme Court','la'],['Maine Supreme Judicial Court','me'],
    ['Supreme Court of Maryland','md'],['Massachusetts Supreme Judicial Court','mass'],['Michigan Supreme Court','mich'],['Minnesota Supreme Court','minn'],
    ['Mississippi Supreme Court','miss'],['Supreme Court of Missouri','mo'],['Montana Supreme Court','mont'],['Nebraska Supreme Court','neb'],
    ['Supreme Court of Nevada','nev'],['New Hampshire Supreme Court','nh'],['Supreme Court of New Jersey','nj'],['New Mexico Supreme Court','nm'],
    ['New York Court of Appeals','ny'],['Supreme Court of North Carolina','nc'],['North Dakota Supreme Court','nd'],['Supreme Court of Ohio','ohio'],
    ['Oklahoma Supreme Court','okla'],['Oklahoma Court of Criminal Appeals','oklacrimapp'],['Oregon Supreme Court','or'],['Supreme Court of Pennsylvania','pa'],
    ['Rhode Island Supreme Court','ri'],['Supreme Court of South Carolina','sc'],['South Dakota Supreme Court','sd'],['Tennessee Supreme Court','tenn'],
    ['Supreme Court of Texas','tex'],['Texas Court of Criminal Appeals','texcrimapp'],['Utah Supreme Court','utah'],['Vermont Supreme Court','vt'],
    ['Supreme Court of Virginia','va'],['Washington Supreme Court','wash'],['Supreme Court of Appeals of West Virginia','wva'],['Wisconsin Supreme Court','wis'],
    ['Wyoming Supreme Court','wyo'],
  ].map(([n, id]) => one(CL(id), n, 'Supreme courts', ['ny', 'del'].includes(id)));

  return [
    { id: 'ct_usfed', name: 'US federal courts', short: 'US Fed', color: '#2b4f7c', cat: 'Courts', court: true, feeds: [
      one(CL('scotus'), 'Supreme Court', 'Supreme courts', true, {
        url: 'court:scotus', quietDays: 45, routes: [cl('scotus'), { key: 'justia', via: 'Justia', url: 'https://law.justia.com/summaryfeed/ussc/' }] }),
      ...circuits,
      both('cadc', 'DC Circuit', 'Appeal courts'),
      one(CL('cafc'), 'Federal Circuit', 'Appeal courts'),
      // SDNY: GovInfo is tried first whichever source is chosen above, then CourtListener.
      both('nysd', 'SDNY', 'Trial courts', true, { fixedOrder: true, routes: [gi('nysd'), cl('nysd')] }),
      one('https://ecf.nysd.uscourts.gov/cgi-bin/rss_outside.pl', 'SDNY docket: opinions and judgments', 'Trial courts', false, {
        filter: 'ecf', note: 'the court\'s own docket feed, filtered. Opening a document needs a PACER login' }),
    ] },
    { id: 'ct_usstate', name: 'US state courts', short: 'US St', color: '#5f6f8a', cat: 'Courts', court: true, feeds: [
      ...states,
      one(CL('delch'), 'Delaware Court of Chancery', 'Trial courts', true),
    ] },
    { id: 'ct_uk', name: 'UK courts', short: 'UK', color: '#7a2e46', cat: 'Courts', court: true, feeds: [
      one(FCL('uksc'), 'UK Supreme Court', 'Supreme courts'),
      one(FCL('ukpc'), 'Privy Council', 'Supreme courts', false),
      one(FCL('ewca/civ'), 'Court of Appeal (Civil)', 'Appeal courts'),
      one(FCL('ewca/crim'), 'Court of Appeal (Criminal)', 'Appeal courts', false),
      one(FCL('ewhc/comm'), 'Commercial Court', 'Trial courts'),
      one(FCL('ewhc/ch'), 'Chancery Division', 'Trial courts', false),
      one(FCL('ewhc/kb'), 'King\'s Bench Division', 'Trial courts', false),
      one(FCL('ewhc/admin'), 'Administrative Court', 'Trial courts', false),
      one('https://api.pa.web.scotcourts.gov.uk/web/rss/Judgments/?Court=Court+of+Session', 'Court of Session (Scotland)', 'Appeal courts', false),
    ] },
    { id: 'ct_intl', name: 'EU and international courts', short: 'Intl', color: '#2f6f6a', cat: 'Courts', court: true, feeds: [
      one('court:cjeu', 'Court of Justice of the EU', 'International', true, { quietDays: 21, routes: [
        { key: 'curia', via: 'CURIA', url: 'https://curia.europa.eu/site/rss.jsp?lang=en' },
        { key: 'news', via: 'News coverage', url: GNC('"Court of Justice of the European Union" OR "EU General Court" ruling') }] }),
      one('https://hudoc.echr.coe.int/app/transform/rss?library=echrengpress&query=contentsitename:ECHR%20AND%20doctype=PR&sort=kpdate%20Descending&start=0&length=20&rankingModelId=11111111-0000-0000-0000-000000000000',
        'European Court of Human Rights', 'International'),
      one(GNC('site:icj-cij.org OR "International Court of Justice" ruling'), 'International Court of Justice (news)', 'International', false),
      one(GNC('"International Criminal Court" decision'), 'International Criminal Court (news)', 'International', false),
    ] },
    { id: 'ct_commonwealth', name: 'Commonwealth courts', short: 'Cwlth', color: '#8a6a2e', cat: 'Courts', court: true, feeds: [
      one('https://legalref.judiciary.hk/lrs/common/rss/newjudgments.fa.xml', 'Hong Kong Court of Final Appeal', 'Supreme courts'),
      one('https://legalref.judiciary.hk/lrs/common/rss/newjudgments.ca.xml', 'Hong Kong Court of Appeal', 'Appeal courts', false),
      one('https://jade.io/xml/au-hca.xml', 'High Court of Australia', 'Supreme courts'),
      one('https://www.judgments.fedcourt.gov.au/rss/fca-judgments', 'Federal Court of Australia', 'Trial courts', false),
      one(GNC('"Supreme Court of Canada" ruling'), 'Supreme Court of Canada (news)', 'Supreme courts'),
      one('https://www.ontariocourts.ca/rss/coa/release_judgments.xml', 'Court of Appeal for Ontario', 'Appeal courts', false),
      one(GNC('"Singapore Court of Appeal" OR "Singapore High Court" OR SICC judgment'), 'Singapore courts (news)', 'Appeal courts'),
      one(GNC('"Supreme Court of New Zealand" OR "New Zealand Court of Appeal" ruling'), 'New Zealand courts (news)', 'Supreme courts', false),
    ] },
  ];
}

// The SDNY docket feed lists every filing. Keep opinions, judgments and decisions only.
const ECF_KEEP = /\b(opinion|judgment|decision|memorandum\s*(?:&|and)\s*order|findings of fact)\b/i;
