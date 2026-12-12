const STATIC_PAGES = new Set<string>([
  '/about',
  '/apply',
  '/careers',
  '/partner',
  '/partners',
  '/help',
  '/support',
  '/contact',
  '/privacy',
  '/terms',
  '/trust',
  '/press',
  '/landing',
]);

const STATIC_PREFIXES = ['/blog'];

export const isStaticPagePath = (pathname: string): boolean => {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (STATIC_PAGES.has(clean)) return true;
  if (clean.endsWith('.html') && clean !== '/index.html') return true;
  return STATIC_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(prefix + '/'));
};
