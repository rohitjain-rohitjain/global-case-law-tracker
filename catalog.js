// ------------------------------------------------------------------
// Courts catalogue for Global Case Law Tracker. The courts themselves are
// defined in courts.js. Here the sections are court levels.
// ------------------------------------------------------------------

const SECTIONS = LEVELS;
const gn = q => 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:7d') + '&hl=en-US&gl=US&ceid=US:en';
const DEFAULT_ENABLED = ['ct_usfed', 'ct_usstate', 'ct_uk', 'ct_intl', 'ct_commonwealth'];
const CATALOG = courtCatalog(level => level);
const CATEGORIES = ['Courts'];
