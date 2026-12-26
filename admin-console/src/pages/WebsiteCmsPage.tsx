import React, { useEffect, useState } from 'react';
import { Globe, FileText, Plus, Trash2, History, Save } from 'lucide-react';
import {
  subscribeCmsPages,
  saveCmsPage,
  subscribeBlogPosts,
  saveBlogPost,
  deleteBlogPost,
  formatAdminError,
} from '../services/adminService';
import type { BlogPostItem, CmsPageItem } from '../types';
import { sanitizeSafeUrl, toSafeSlug } from '../../../src/utils/adminRbac';
import { Language, i18n } from '../i18n';
import { useAdminFeedback } from '../components/AdminFeedback';

const DEFAULT_PAGES: CmsPageItem[] = [
  { id: 'home', slug: '/', label: 'Home / Web App', title: 'Ennvo', metaDescription: 'Connect, share reels, photos & songs.', heroTitle: 'Welcome to Ennvo', heroSubtitle: 'Fast, expressive social media.', ctaLabel: 'Open App', ctaUrl: '/', bannerText: '', status: 'published' },
  { id: 'landing', slug: '/landing', label: 'Landing Page', title: 'Ennvo — Social Media Reimagined', metaDescription: 'Discover reels, photo lab, and song lab.', heroTitle: 'Your World, Connected', heroSubtitle: 'Built for creators and communities.', ctaLabel: 'Get Started', ctaUrl: '/', bannerText: '', status: 'published' },
  { id: 'about', slug: '/about', label: 'About', title: 'About Ennvo', metaDescription: 'Our mission and story.', heroTitle: 'About Ennvo', heroSubtitle: 'Independent social platform focused on speed and creativity.', ctaLabel: 'Help Center', ctaUrl: '/help', bannerText: '', status: 'published' },
  { id: 'help', slug: '/help', label: 'Help Center', title: 'Ennvo Help Center', metaDescription: 'Guides, safety, and support.', heroTitle: 'How can we help?', heroSubtitle: 'Answers to common account and safety questions.', ctaLabel: 'Contact Support', ctaUrl: '/contact', bannerText: '', status: 'published' },
  { id: 'privacy', slug: '/privacy', label: 'Privacy Policy', title: 'Privacy Policy • Ennvo', metaDescription: 'How Ennvo protects your data.', heroTitle: 'Privacy Policy', heroSubtitle: 'Clear and transparent privacy protections.', ctaLabel: 'Terms', ctaUrl: '/terms', bannerText: '', status: 'published' },
  { id: 'terms', slug: '/terms', label: 'Terms of Service', title: 'Terms • Ennvo', metaDescription: 'Community guidelines and terms.', heroTitle: 'Terms & Conditions', heroSubtitle: 'Rules that keep Ennvo safe for everyone.', ctaLabel: 'Back to App', ctaUrl: '/', bannerText: '', status: 'published' },
];

export const WebsiteCmsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const { notify, askConfirm } = useAdminFeedback();
  const [tab, setTab] = useState<'pages' | 'blog'>('pages');
  const [remotePages, setRemotePages] = useState<CmsPageItem[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string>('landing');
  const [draftPage, setDraftPage] = useState<CmsPageItem>(DEFAULT_PAGES[1]);
  const [savingPage, setSavingPage] = useState(false);

  const [blogs, setBlogs] = useState<BlogPostItem[]>([]);
  const [editingBlog, setEditingBlog] = useState<Partial<BlogPostItem>>({
    title: '',
    slug: '',
    excerpt: '',
    body: '',
    category: 'Announcements',
    tags: [],
    coverUrl: '',
    author: 'Ennvo Team',
    seoTitle: '',
    metaDescription: '',
    status: 'draft',
  });
  const [savingBlog, setSavingBlog] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const u1 = subscribeCmsPages(setRemotePages, (e) => setError(formatAdminError(e)));
    const u2 = subscribeBlogPosts(setBlogs, (e) => setError(formatAdminError(e)));
    return () => {
      u1();
      u2();
    };
  }, []);

  const mergedPages = DEFAULT_PAGES.map((def) => remotePages.find((r) => r.id === def.id) || def);

  useEffect(() => {
    const found = mergedPages.find((p) => p.id === selectedPageId);
    if (found) setDraftPage({ ...found });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPageId, remotePages]);

  const handleSavePage = async (status: 'draft' | 'published') => {
    if (draftPage.ctaUrl && !sanitizeSafeUrl(draftPage.ctaUrl)) {
      notify('CTA URL must start with https://, http://, or /', 'error');
      return;
    }
    setSavingPage(true);
    try {
      await saveCmsPage({ ...draftPage, status }, `${status === 'published' ? 'Published' : 'Saved draft for'} ${draftPage.label}`);
      notify(status === 'published' ? `Published ${draftPage.label}` : 'Draft saved', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingPage(false);
    }
  };

  const handleSaveBlog = async (e: React.FormEvent, status: 'draft' | 'published') => {
    e.preventDefault();
    if (!editingBlog.title?.trim()) return;
    if (editingBlog.coverUrl && !sanitizeSafeUrl(editingBlog.coverUrl)) {
      notify('Cover image URL must be http(s) or a relative path', 'error');
      return;
    }
    setSavingBlog(true);
    try {
      await saveBlogPost(
        {
          ...editingBlog,
          title: editingBlog.title.trim(),
          slug: editingBlog.slug?.trim() || toSafeSlug(editingBlog.title),
          status,
        },
        `${status === 'published' ? 'Published' : 'Saved'} blog post`
      );
      notify(status === 'published' ? 'Blog post published' : 'Blog draft saved', 'success');
      setEditingBlog({
        title: '',
        slug: '',
        excerpt: '',
        body: '',
        category: 'Announcements',
        tags: [],
        coverUrl: '',
        author: 'Ennvo Team',
        seoTitle: '',
        metaDescription: '',
        status: 'draft',
      });
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingBlog(false);
    }
  };

  const handleDeleteBlog = async (b: BlogPostItem) => {
    const res = await askConfirm({
      title: `Delete "${b.title}"?`,
      description: 'Removes this article from the Firestore blog collection.',
      confirmLabel: 'Delete Article',
      danger: true,
      requireReason: true,
      defaultReason: 'Removed outdated blog post',
    });
    if (!res.confirmed) return;
    try {
      await deleteBlogPost(b.id, res.reason);
      notify('Article deleted', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
            {t.cms}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Manage public page copy, SEO metadata, revision history, and blog articles with safe URL validation.
          </p>
        </div>

        <div className="inline-flex bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] p-1 rounded-lg text-xs font-medium self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('pages')}
            className={`px-3 py-1.5 rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'pages' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5" /> Pages ({mergedPages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('blog')}
            className={`px-3 py-1.5 rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'blog' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Blog ({blogs.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {tab === 'pages' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.06] text-xs font-semibold text-slate-500">
              Public Site Pages
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {mergedPages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPageId(p.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                    selectedPageId === p.id
                      ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-800 dark:text-sky-200'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.02] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{p.label}</div>
                    <div className="font-mono text-[11px] text-slate-400">{p.slug}</div>
                  </div>
                  <span className="text-[11px] capitalize text-slate-400">{p.status}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{draftPage.label}</h2>
                <div className="font-mono text-[11px] text-slate-400">{draftPage.slug}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingPage}
                  onClick={() => handleSavePage('draft')}
                  className="h-8 px-3 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] font-medium cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={savingPage}
                  onClick={() => handleSavePage('published')}
                  className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Publish
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-500 block mb-1">SEO Title</label>
                <input
                  type="text"
                  value={draftPage.title}
                  onChange={(e) => setDraftPage({ ...draftPage, title: e.target.value })}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Announcement Banner</label>
                <input
                  type="text"
                  value={draftPage.bannerText}
                  onChange={(e) => setDraftPage({ ...draftPage, bannerText: e.target.value })}
                  placeholder="Optional top banner text"
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="text-slate-500 block mb-1">Meta Description</label>
              <textarea
                rows={2}
                value={draftPage.metaDescription}
                onChange={(e) => setDraftPage({ ...draftPage, metaDescription: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-500 block mb-1">Hero Headline</label>
                <input
                  type="text"
                  value={draftPage.heroTitle}
                  onChange={(e) => setDraftPage({ ...draftPage, heroTitle: e.target.value })}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Hero Subtitle</label>
                <input
                  type="text"
                  value={draftPage.heroSubtitle}
                  onChange={(e) => setDraftPage({ ...draftPage, heroSubtitle: e.target.value })}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">CTA Button Label</label>
                <input
                  type="text"
                  value={draftPage.ctaLabel}
                  onChange={(e) => setDraftPage({ ...draftPage, ctaLabel: e.target.value })}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">CTA Destination URL</label>
                <input
                  type="text"
                  value={draftPage.ctaUrl}
                  onChange={(e) => setDraftPage({ ...draftPage, ctaUrl: e.target.value })}
                  placeholder="/help or https://..."
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            {(draftPage.revisions || []).length > 0 && (
              <div className="pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Recent Revisions
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {(draftPage.revisions || []).slice(0, 4).map((rev, i) => (
                    <div key={`${rev.savedAt}-${i}`} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        {rev.title} · <span className="text-slate-400">{new Date(rev.savedAt).toLocaleString()}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPage({
                            ...draftPage,
                            title: rev.title,
                            heroTitle: rev.heroTitle,
                            heroSubtitle: rev.heroSubtitle,
                          })
                        }
                        className="text-sky-600 dark:text-sky-400 font-medium hover:underline cursor-pointer shrink-0"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => handleSaveBlog(e, 'published')}
            className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-sky-600" />
              <span>{editingBlog.id ? 'Edit Article' : 'New Blog Article'}</span>
            </h2>
            <div>
              <label className="text-slate-500 block mb-1">Title</label>
              <input
                type="text"
                required
                value={editingBlog.title || ''}
                onChange={(e) => setEditingBlog({ ...editingBlog, title: e.target.value })}
                placeholder="Ennvo 2.0 Release Notes"
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500 block mb-1">Slug</label>
                <input
                  type="text"
                  value={editingBlog.slug || ''}
                  onChange={(e) => setEditingBlog({ ...editingBlog, slug: toSafeSlug(e.target.value) })}
                  placeholder="auto-generated"
                  className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Category</label>
                <input
                  type="text"
                  value={editingBlog.category || ''}
                  onChange={(e) => setEditingBlog({ ...editingBlog, category: e.target.value })}
                  className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Cover Image URL (https://)</label>
              <input
                type="text"
                value={editingBlog.coverUrl || ''}
                onChange={(e) => setEditingBlog({ ...editingBlog, coverUrl: e.target.value })}
                placeholder="https://..."
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Excerpt</label>
              <input
                type="text"
                value={editingBlog.excerpt || ''}
                onChange={(e) => setEditingBlog({ ...editingBlog, excerpt: e.target.value })}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Article Body</label>
              <textarea
                rows={5}
                value={editingBlog.body || ''}
                onChange={(e) => setEditingBlog({ ...editingBlog, body: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={savingBlog}
                onClick={(e) => handleSaveBlog(e as any, 'draft')}
                className="h-9 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="submit"
                disabled={savingBlog}
                className="h-9 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
              >
                Publish
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] text-sm font-semibold text-slate-900 dark:text-white">
              Articles ({blogs.length})
            </div>
            {blogs.length === 0 ? (
              <div className="py-12 px-5 text-center text-xs text-slate-400">
                No blog articles saved yet. Create your first post on the left.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {blogs.map((b) => (
                  <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{b.title}</div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5 tabular-nums">
                        /blog/{b.slug} · {b.category} · {b.readingTimeMin}m read · <span className="capitalize">{b.status}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingBlog({ ...b })}
                        className="text-sky-600 dark:text-sky-400 font-medium hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlog(b)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
