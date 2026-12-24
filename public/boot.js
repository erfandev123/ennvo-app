/* Applied before first paint so light/dark mode never flashes.
   Kept external so Content-Security-Policy can stay strict. */
(function () {
  try {
    var stored = localStorage.getItem('ennvo_theme_mode');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored === 'dark' || ((stored !== 'light') && prefersDark);
    var root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
      root.style.backgroundColor = document.querySelector('#root') ? '#000000' : '#07090d';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#07090d' : '#0ea5e9');
    }
  } catch (e) {}
})();

/* Promote preloaded async stylesheets once DOM is ready. */
document.addEventListener('DOMContentLoaded', function () {
  var links = document.querySelectorAll('link[data-async-css]');
  for (var i = 0; i < links.length; i++) {
    links[i].setAttribute('rel', 'stylesheet');
    links[i].removeAttribute('data-async-css');
  }
});
