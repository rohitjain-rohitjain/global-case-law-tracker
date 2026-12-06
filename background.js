// Global Case Law Tracker: background script.
//
// 1. "Open on every new tab": when you open a new tab and the setting is Yes,
//    the tab is switched to the tracker. When it is No (the default),
//    nothing happens. If you also use Front Page, switch this on in only one
//    of the two, or both will try to take over the new tab.
// 2. Clicking the toolbar icon always opens the courts page.

const PAGE = chrome.runtime.getURL('newtab.html');
const NEW_TAB = /^(chrome|edge|brave):\/\/(newtab|new-tab-page)\/?$/i;
const handled = new Set();

async function newTabEnabled() {
  const r = await chrome.storage.local.get('fp_newtab');
  return r.fp_newtab === true;           // default: No
}
async function maybeOpen(tab) {
  const url = tab.pendingUrl || tab.url || '';
  if (!NEW_TAB.test(url) || handled.has(tab.id)) return;
  if (!(await newTabEnabled())) return;
  handled.add(tab.id);
  chrome.tabs.update(tab.id, { url: PAGE });
}
chrome.tabs.onCreated.addListener(maybeOpen);
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (info.url) maybeOpen(tab); });
chrome.tabs.onRemoved.addListener(id => handled.delete(id));
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: PAGE }));
