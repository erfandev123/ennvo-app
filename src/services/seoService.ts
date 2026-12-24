/**
 * Ennvo Official Platform SEO & Meta Manager
 * Ensures compliant, dynamic, client-side metadata updates for SPA navigation
 * while protecting private routes with noindex directives.
 */

export interface PageSEOConfig {
  title: string;
  description: string;
  canonical?: string;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogUrl?: string;
  ogImage?: string;
}

const DEFAULT_CANONICAL = 'https://ennvo.vercel.app/';
const DEFAULT_OG_IMAGE = 'https://ennvo.vercel.app/og-image.jpg';

export const OFFICIAL_BRAND_SEO: PageSEOConfig = {
  title: 'Ennvo',
  description: 'Ennvo is a free social app for reels, stories, messaging and HD video calls. Fast, simple and built for everyone.',
  canonical: DEFAULT_CANONICAL,
  robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  ogTitle: 'Ennvo',
  ogDescription: 'Ennvo is a free social app for reels, stories, messaging and HD video calls. Fast, simple and built for everyone.',
  ogUrl: DEFAULT_CANONICAL,
  ogImage: DEFAULT_OG_IMAGE,
};

function getOrCreateMeta(attrName: 'name' | 'property', attrValue: string): HTMLMetaElement {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  return el;
}

function getOrCreateCanonicalLink(): HTMLLinkElement {
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  return el;
}

export function updatePageSEO(config: Partial<PageSEOConfig>) {
  if (typeof document === 'undefined') return;

  const title = config.title || OFFICIAL_BRAND_SEO.title;
  const description = config.description || OFFICIAL_BRAND_SEO.description;
  const canonical = config.canonical || OFFICIAL_BRAND_SEO.canonical || DEFAULT_CANONICAL;
  const robots = config.robots || OFFICIAL_BRAND_SEO.robots || 'index, follow';
  const ogTitle = config.ogTitle || title;
  const ogDescription = config.ogDescription || description;
  const ogUrl = config.ogUrl || canonical;
  const ogImage = config.ogImage || DEFAULT_OG_IMAGE;

  // 1. Update Document Title
  document.title = title;

  // 2. Update Standard Meta Tags
  getOrCreateMeta('name', 'description').setAttribute('content', description);
  getOrCreateMeta('name', 'robots').setAttribute('content', robots);

  // 3. Update Canonical Link
  const canonicalLink = getOrCreateCanonicalLink();
  canonicalLink.setAttribute('href', canonical);

  // 4. Update OpenGraph Tags & Brand Site Name
  getOrCreateMeta('name', 'application-name').setAttribute('content', 'Ennvo');
  getOrCreateMeta('name', 'apple-mobile-web-app-title').setAttribute('content', 'Ennvo');
  getOrCreateMeta('property', 'og:site_name').setAttribute('content', 'Ennvo');
  getOrCreateMeta('property', 'og:title').setAttribute('content', ogTitle);
  getOrCreateMeta('property', 'og:description').setAttribute('content', ogDescription);
  getOrCreateMeta('property', 'og:url').setAttribute('content', ogUrl);
  getOrCreateMeta('property', 'og:image').setAttribute('content', ogImage);

  // 5. Update Twitter Tags
  getOrCreateMeta('name', 'twitter:title').setAttribute('content', ogTitle);
  getOrCreateMeta('name', 'twitter:description').setAttribute('content', ogDescription);
  getOrCreateMeta('name', 'twitter:image').setAttribute('content', ogImage);
}

/**
 * Route-specific SEO profiles ensuring private user data is never indexed
 */
export function applyRouteSEO(page: string, params?: { userName?: string; isAuth?: boolean; authScreen?: string }) {
  switch (page) {
    case 'home':
    case 'welcome':
    case 'auth':
      updatePageSEO(OFFICIAL_BRAND_SEO);
      break;

    case 'search':
      updatePageSEO({
        title: 'Discover & Search Creators • Ennvo Social',
        description: 'Explore trending creators, viral reels, and lively communities on Ennvo — the official social media app by Erfan Sarker.',
        canonical: 'https://ennvo.vercel.app/search',
        robots: 'index, follow',
      });
      break;

    case 'reels':
      updatePageSEO({
        title: 'Feed • Ennvo',
        description: 'Scroll photos, stories, posts, and updates from friends and creators on Ennvo.',
        canonical: 'https://ennvo.vercel.app/feed',
        robots: 'index, follow',
      });
      break;

    case 'profile':
      if (params?.userName) {
        updatePageSEO({
          title: `${params.userName} • Ennvo Profile`,
          description: `Connect with ${params.userName} on Ennvo, the official social networking platform.`,
          canonical: 'https://ennvo.vercel.app/',
          robots: 'noindex, follow', // Keep user profile private unless public profile index is desired
        });
      } else {
        updatePageSEO({
          title: 'My Profile • Ennvo',
          robots: 'noindex, nofollow',
        });
      }
      break;

    case 'messages':
      updatePageSEO({
        title: 'Private Messages • Ennvo',
        description: 'Encrypted, private messaging on Ennvo.',
        robots: 'noindex, nofollow',
      });
      break;

    case 'notifications':
      updatePageSEO({
        title: 'Notifications • Ennvo',
        robots: 'noindex, nofollow',
      });
      break;

    case 'settings':
      updatePageSEO({
        title: 'Account Settings • Ennvo',
        robots: 'noindex, nofollow',
      });
      break;

    case 'edit-profile':
      updatePageSEO({
        title: 'Edit Profile • Ennvo',
        robots: 'noindex, nofollow',
      });
      break;

    case 'create':
      updatePageSEO({
        title: 'Create Post or Reel • Ennvo',
        robots: 'noindex, nofollow',
      });
      break;

    case 'song-lab':
      updatePageSEO({
        title: 'Song Lab — Ennvo',
        description: 'Preview audio tracks, craft quick beats, and attach music to your posts and reels on Ennvo.',
        canonical: 'https://ennvo.vercel.app/song-lab',
        robots: 'index, follow',
      });
      break;

    case 'photo-lab':
      updatePageSEO({
        title: 'Photo Lab — Ennvo',
        description: 'Browse curated photos, tweak color presets and aspect ratios, and share directly to Ennvo.',
        canonical: 'https://ennvo.vercel.app/photo-lab',
        robots: 'index, follow',
      });
      break;

    case 'admin':
      updatePageSEO({
        title: 'Admin Console • Ennvo',
        robots: 'noindex, nofollow',
      });
      break;

    default:
      updatePageSEO(OFFICIAL_BRAND_SEO);
      break;
  }
}
