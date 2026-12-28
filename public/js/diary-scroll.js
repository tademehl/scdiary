// The same server-rendered link works without JS and lets crawlers walk the archive.
(() => {
  const list = document.querySelector('main > .entries');
  const link = document.querySelector('main > #older-entries');
  if (!link || !list || !('IntersectionObserver' in window)) return;

  let loading = false;
  const observer = new IntersectionObserver(async records => {
    if (loading || !records.some(record => record.isIntersecting)) return;
    loading = true;
    observer.disconnect();
    try {
      const response = await fetch(link.href);
      if (!response.ok || response.redirected) throw new Error();
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const articles = doc.querySelectorAll('main > .entries > article.entry');
      const older = doc.querySelector('main > #older-entries');
      const path = older?.getAttribute('href');
      if (!articles.length || (older && (!/^\/\?before=[\w-]+$/.test(path) ||
          path === link.getAttribute('href')))) throw new Error();
      list.append(...articles);
      if (!older) {
        link.remove();
        return;
      }
      link.setAttribute('href', path);
      observer.observe(list.lastElementChild);
    } catch {
      // A real link is a usable fallback on slow or interrupted connections.
      link.hidden = false;
    } finally {
      loading = false;
    }
  }, { rootMargin: '0px 0px 1000px 0px' });

  link.hidden = true;
  observer.observe(list.lastElementChild);
})();
