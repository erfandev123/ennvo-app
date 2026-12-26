const ALLOWED_CMS_PAGES = new Set(['landing', 'about', 'help', 'support', 'privacy', 'terms', 'blog']);
const FS_PUBLIC_BASE = 'https://firestore.googleapis.com/v1/projects/ennvo-6c01c/databases/(default)/documents';

function decodeFsVal(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeFsVal);
  if ('mapValue' in v) return decodeFsDoc(v.mapValue.fields || {});
  return undefined;
}

function decodeFsDoc(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  Object.keys(fields).forEach((k) => {
    out[k] = decodeFsVal(fields[k]);
  });
  return out;
}

export default async function handler(req, res) {
  const rawPage = typeof req.query?.page === 'string' ? req.query.page.trim().toLowerCase() : '';
  const pageId = ALLOWED_CMS_PAGES.has(rawPage) ? rawPage : '';

  let maintenance = null;
  let page = null;
  let blogPosts = [];

  try {
    const androidRes = await fetch(`${FS_PUBLIC_BASE}/appConfig/android`);
    if (androidRes.ok) {
      const androidDoc = decodeFsDoc((await androidRes.json())?.fields);
      if (androidDoc.maintenance && typeof androidDoc.maintenance === 'object') {
        maintenance = androidDoc.maintenance;
      }
    }
  } catch {}

  if (pageId) {
    try {
      const pageRes = await fetch(`${FS_PUBLIC_BASE}/cmsPages/${encodeURIComponent(pageId)}`);
      if (pageRes.ok) {
        const docData = decodeFsDoc((await pageRes.json())?.fields);
        if (docData.status === 'published') page = docData;
      }
    } catch {}
  }

  if (pageId === 'blog') {
    try {
      const blogRes = await fetch(`${FS_PUBLIC_BASE}/blogPosts?pageSize=20`);
      if (blogRes.ok) {
        const json = await blogRes.json();
        blogPosts = (json?.documents || [])
          .map((d) => decodeFsDoc(d?.fields))
          .filter((p) => p && p.status === 'published' && p.title)
          .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
          .slice(0, 12);
      }
    } catch {}
  }

  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  return res.status(200).json({ maintenance, page, blogPosts });
}
