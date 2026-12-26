/* Ennvo public pages – ultra-lightweight, zero-reflow shared interactions. */
(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  // Theme toggle (syncs with the main Ennvo web app via ennvo_theme_mode)
  const applyTheme = (isDark, persist) => {
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    root.style.backgroundColor = isDark ? '#07090d' : '#f7f9fc';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#07090d' : '#0ea5e9');
    }
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('title', isDark ? 'Light mode' : 'Dark mode');
    });
    if (persist) {
      try {
        localStorage.setItem('ennvo_theme_mode', isDark ? 'dark' : 'light');
      } catch (e) {}
    }
  };

  const mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const resolveStoredOrSystemDark = () => {
    try {
      const stored = localStorage.getItem('ennvo_theme_mode');
      if (stored === 'dark') return true;
      if (stored === 'light') return false;
    } catch (e) {}
    return Boolean(mediaQuery && mediaQuery.matches);
  };

  applyTheme(resolveStoredOrSystemDark(), false);

  if (mediaQuery) {
    const onSystemThemeChange = (ev) => {
      try {
        const stored = localStorage.getItem('ennvo_theme_mode');
        if (stored === 'dark' || stored === 'light') return;
      } catch (e) {}
      applyTheme(Boolean(ev.matches), false);
    };
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onSystemThemeChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(onSystemThemeChange);
    }
  }

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(!root.classList.contains('dark'), true);
    });
  });

  window.addEventListener('storage', (event) => {
    if (event.key === 'ennvo_theme_mode') {
      applyTheme(resolveStoredOrSystemDark(), false);
    }
  });

  // Header elevation on scroll
  const header = document.querySelector('.site-header');
  if (header) {
    let headerTick = false;
    const syncHeader = () => {
      headerTick = false;
      header.classList.toggle('is-scrolled', window.scrollY > 10);
    };
    syncHeader();
    window.addEventListener(
      'scroll',
      () => {
        if (!headerTick) {
          headerTick = true;
          requestAnimationFrame(syncHeader);
        }
      },
      { passive: true }
    );
  }

  // Highlight active route in the unified navigation bar
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  document.querySelectorAll('.nav-links a[href]').forEach((link) => {
    const href = (link.getAttribute('href') || '').replace(/\/+$/, '') || '/';
    if (href === path || (href === '/blog' && path.startsWith('/blog'))) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }
  });

  // Mobile navigation drawer
  const navToggle = document.querySelector('[data-nav-toggle]');
  const navMenu = document.querySelector('[data-nav-links]');
  if (navToggle && navMenu) {
    const closeNav = () => {
      navMenu.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
    };
    navToggle.addEventListener('click', () => {
      const open = navMenu.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    navMenu.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeNav();
    });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.nav') && navMenu.classList.contains('is-open')) {
        closeNav();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeNav();
    });
  }

  // Scroll reveal (never leaves content stuck invisible)
  const revealItems = Array.from(document.querySelectorAll('.reveal'));
  if (revealItems.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealItems.forEach((item) => item.classList.add('is-visible'));
    } else {
      const vh = window.innerHeight || 900;
      revealItems.forEach((item) => {
        const rect = item.getBoundingClientRect();
        if (rect.top < vh + 120) {
          item.classList.add('is-visible');
        }
      });
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '140px 0px 140px 0px', threshold: 0.01 }
      );
      revealItems.forEach((item) => {
        if (!item.classList.contains('is-visible')) observer.observe(item);
      });
      window.setTimeout(() => revealItems.forEach((item) => item.classList.add('is-visible')), 450);
    }
  }

  // Crisp tabular count-up numbers
  const counters = Array.from(document.querySelectorAll('[data-count]'));
  if (counters.length && !reduceMotion && 'IntersectionObserver' in window) {
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          const target = Number(el.getAttribute('data-count'));
          const suffix = el.getAttribute('data-suffix') || '';
          if (!Number.isFinite(target)) return;
          const duration = 760;
          const started = performance.now();
          const tick = (now) => {
            const progress = Math.min((now - started) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            el.textContent = Math.round(target * eased) + suffix;
            if (progress < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          counterObserver.unobserve(el);
        });
      },
      { threshold: 0.4 }
    );
    counters.forEach((counter) => counterObserver.observe(counter));
  }

  // Keep native pointer rock-solid; enhance cards and stage directly via hover
  if (finePointer && !reduceMotion) {
    // Subtle card spotlight via cached bounds on pointerenter (zero reflow during pointermove)
    document.querySelectorAll('.spotlight-card').forEach((card) => {
      let rect = null;
      let cardTick = false;
      let cx = 0;
      let cy = 0;
      card.addEventListener('pointerenter', () => {
        rect = card.getBoundingClientRect();
      });
      card.addEventListener(
        'pointermove',
        (event) => {
          if (!rect) rect = card.getBoundingClientRect();
          cx = event.clientX - rect.left;
          cy = event.clientY - rect.top;
          if (!cardTick) {
            cardTick = true;
            requestAnimationFrame(() => {
              cardTick = false;
              card.style.setProperty('--card-x', `${cx.toFixed(0)}px`);
              card.style.setProperty('--card-y', `${cy.toFixed(0)}px`);
            });
          }
        },
        { passive: true }
      );
      card.addEventListener('pointerleave', () => {
        rect = null;
      });
    });

    // Subtle GPU-accelerated 3D tilt for the hero stage (cached rect on pointerenter)
    document.querySelectorAll('[data-tilt]').forEach((card) => {
      const strength = Number(card.getAttribute('data-tilt')) || 4;
      let rect = null;
      let tiltTick = false;
      let px = 0;
      let py = 0;
      card.addEventListener('pointerenter', () => {
        rect = card.getBoundingClientRect();
      });
      card.addEventListener(
        'pointermove',
        (event) => {
          if (!rect) rect = card.getBoundingClientRect();
          px = (event.clientX - rect.left) / rect.width - 0.5;
          py = (event.clientY - rect.top) / rect.height - 0.5;
          if (!tiltTick) {
            tiltTick = true;
            requestAnimationFrame(() => {
              tiltTick = false;
              card.style.transform = `perspective(1200px) rotateX(${(-py * strength).toFixed(2)}deg) rotateY(${(px * strength).toFixed(2)}deg)`;
            });
          }
        },
        { passive: true }
      );
      card.addEventListener('pointerleave', () => {
        rect = null;
        card.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
      });
    });
  }

  // GPU-composited scroll progress hairline
  if (!reduceMotion && document.body && document.documentElement.scrollHeight > window.innerHeight * 1.2) {
    let progressEl = document.querySelector('.scroll-progress');
    if (!progressEl) {
      progressEl = document.createElement('div');
      progressEl.className = 'scroll-progress';
      progressEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(progressEl);
    }
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    updateProgress();
    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateProgress);
        }
      },
      { passive: true }
    );
  }

  // Category filters (Journal)
  document.querySelectorAll('[data-filter-group]').forEach((group) => {
    const tabs = Array.from(group.querySelectorAll('[data-filter-btn]'));
    const items = Array.from(group.querySelectorAll('[data-filter-item]'));
    const countEl = group.querySelector('[data-filter-count]');
    if (!tabs.length || !items.length) return;

    const applyFilter = (category) => {
      let visibleCount = 0;
      items.forEach((item) => {
        const cats = (item.getAttribute('data-filter-item') || '').split(/\s+/);
        const match = category === 'all' || cats.includes(category);
        item.classList.toggle('guide-hidden', !match);
        if (match) {
          visibleCount += 1;
          item.classList.add('is-visible');
        }
      });
      tabs.forEach((btn) => {
        const active = btn.getAttribute('data-filter-btn') === category;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (countEl) {
        countEl.textContent = `Showing ${visibleCount} of ${items.length} guides`;
      }
    };

    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyFilter(btn.getAttribute('data-filter-btn') || 'all');
      });
    });
  });

  // Interactive timeline steps
  document.querySelectorAll('[data-timeline-track]').forEach((track) => {
    const steps = Array.from(track.querySelectorAll('[data-timeline-step]'));
    if (!steps.length) return;
    const activate = (target) => {
      steps.forEach((step) => {
        const isCurrent = step === target;
        step.classList.toggle('is-active', isCurrent);
        step.setAttribute('aria-current', isCurrent ? 'step' : 'false');
      });
    };
    steps.forEach((step) => {
      step.addEventListener('click', () => activate(step));
      step.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate(step);
        }
      });
    });
  });

  // Keep copyright year current
  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  // Live CMS, Website Maintenance, Announcement Banner & Published Blog sync (zero rebuild, XSS-safe)
  const safeHref = (raw) => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    } catch (e) {}
    return '';
  };

  const pageSlugMap = {
    '/landing': 'landing',
    '/about': 'about',
    '/help': 'help',
    '/support': 'support',
    '/privacy': 'privacy',
    '/terms': 'terms',
    '/blog': 'blog',
  };
  const cmsId = pageSlugMap[path] || '';

  const syncPublicCms = async () => {
    try {
      const qs = cmsId ? `?page=${encodeURIComponent(cmsId)}` : '';
      const res = await fetch(`/api/public/cms${qs}`);
      if (!res.ok) return;
      const payload = await res.json();

      // 1. Scoped Website Maintenance Check
      const maint = payload && payload.maintenance;
      if (maint && maint.enabled && (maint.scope === 'full' || maint.scope === 'website')) {
        const bar = document.createElement('div');
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'position:sticky;top:0;z-index:9999;background:#b45309;color:#fff;padding:12px 16px;text-align:center;font:600 14px/1.4 Plus Jakarta Sans,system-ui,sans-serif;';
        bar.textContent = (maint.title ? maint.title + ' — ' : '') + (maint.message || 'Scheduled maintenance is in progress.');
        document.body.prepend(bar);
      }

      // 2. Page Copy, Announcement Banner & SEO
      const data = payload && payload.page;
      if (data && data.status === 'published') {
        if (data.seoTitle) document.title = String(data.seoTitle);
        if (data.seoDescription) {
          const md = document.querySelector('meta[name="description"]');
          if (md) md.setAttribute('content', String(data.seoDescription));
        }
        if (data.announcementBanner) {
          const banner = document.createElement('div');
          banner.style.cssText = 'background:#0284c7;color:#fff;padding:10px 16px;text-align:center;font:600 13px/1.4 Plus Jakarta Sans,system-ui,sans-serif;';
          banner.textContent = String(data.announcementBanner);
          document.body.prepend(banner);
        }
        const h1 = document.querySelector('main h1');
        if (h1 && data.heroTitle) h1.textContent = String(data.heroTitle);
        const sub = document.querySelector('.hero-sub');
        if (sub && data.heroSubtitle) sub.textContent = String(data.heroSubtitle);
        const safeCta = safeHref(data.ctaUrl);
        if (data.ctaLabel && safeCta) {
          const cta = document.querySelector('.cta-dark .btn-primary, main .btn-primary');
          if (cta) {
            cta.textContent = String(data.ctaLabel);
            cta.setAttribute('href', safeCta);
          }
        }
      }

      // 3. Published Blog Posts Injection on /blog
      const published = (payload && Array.isArray(payload.blogPosts)) ? payload.blogPosts : [];
      if (path === '/blog' && published.length > 0) {
        const anchor = document.querySelector('main .wrap');
        if (anchor && anchor.firstChild) {
          const section = document.createElement('section');
          section.style.cssText = 'margin:24px 0 36px;display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));';
          published.slice(0, 6).forEach((post) => {
            const card = document.createElement('article');
            card.style.cssText = 'border:1px solid rgba(148,163,184,0.28);border-radius:16px;padding:18px;background:rgba(255,255,255,0.03);';
            const meta = document.createElement('div');
            meta.style.cssText = 'font-size:12px;opacity:0.7;margin-bottom:6px;';
            meta.textContent = [post.category || 'Update', post.readingTimeMin ? `${post.readingTimeMin} min read` : ''].filter(Boolean).join(' · ');
            const title = document.createElement('h3');
            title.style.cssText = 'margin:0 0 6px;font-size:18px;line-height:1.3;';
            title.textContent = String(post.title);
            const excerpt = document.createElement('p');
            excerpt.style.cssText = 'margin:0;font-size:14px;line-height:1.5;opacity:0.85;';
            excerpt.textContent = String(post.excerpt || post.metaDescription || '').slice(0, 180);
            card.appendChild(meta);
            card.appendChild(title);
            card.appendChild(excerpt);
            section.appendChild(card);
          });
          const heading = document.createElement('h2');
          heading.style.cssText = 'margin:28px 0 8px;font-size:22px;';
          heading.textContent = 'Latest Updates';
          anchor.insertBefore(section, anchor.firstChild.nextSibling);
          anchor.insertBefore(heading, section);
        }
      }
    } catch (e) {
      // Non-blocking fallback to built-in static HTML
    }
  };
  if (typeof fetch === 'function') {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(syncPublicCms, { timeout: 1500 });
    } else {
      window.setTimeout(syncPublicCms, 250);
    }
  }
})();
