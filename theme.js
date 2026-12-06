// Applies the chosen theme before the page draws, so there is no flash.
// Themes: auto (follows the computer), classic, sepia, dark, terminal.
(function () {
  function apply(choice) {
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var t = choice === 'auto' || !choice ? (dark ? 'dark' : 'classic') : choice;
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle('is-dark', t === 'dark' || t === 'terminal');
  }
  var pick = 'auto';
  try { pick = (JSON.parse(localStorage.getItem('fp_prefs') || '{}').theme) || 'auto'; } catch (e) {}
  apply(pick);
  window.fpApplyTheme = apply;
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    var p = 'auto'; try { p = (JSON.parse(localStorage.getItem('fp_prefs') || '{}').theme) || 'auto'; } catch (e) {}
    if (p === 'auto') apply('auto');
  });
})();
