/* Ennvo public pages – shared, dependency-free interactions. */
(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  // Header elevation on scroll
  const header = document.querySelector('.site-header');
  if (header) {
    const syncHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 10);
    syncHeader();
    window.addEventListener('scroll', syncHeader, { passive: true });
  }

  // Mobile navigation
  const navToggle = document.querySelector('[data-nav-toggle]');
  const navLinks = document.querySelector('[data-nav-links]');
  if (navToggle && navLinks) {
    const closeNav = () => {
      navLinks.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
    };
    navToggle.addEventListener('click', () => {
      const open = navLinks.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    navLinks.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeNav();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeNav();
    });
  }

  // Reveal content as it enters the viewport
  const revealItems = Array.from(document.querySelectorAll('.reveal'));
  if (revealItems.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealItems.forEach((item) => item.classList.add('is-visible'));
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      );
      revealItems.forEach((item) => observer.observe(item));
      // Safety net: never leave content invisible if something goes wrong.
      window.setTimeout(() => revealItems.forEach((item) => item.classList.add('is-visible')), 2600);
    }
  }

  // Count-up numbers, e.g. <span data-count="6">6</span>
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
          const duration = 1100;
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
      { threshold: 0.5 }
    );
    counters.forEach((counter) => counterObserver.observe(counter));
  }

  // Cursor: vibrant social spotlight + precision dot + trailing ring + optional social reaction sparks
  if (finePointer && !reduceMotion) {
    const glow = document.querySelector('[data-cursor-glow]');
    const dot = document.querySelector('.cursor-dot');
    const ring = document.querySelector('.cursor-ring');
    const socialMode = document.body.hasAttribute('data-social-cursor') || !!(glow && glow.hasAttribute('data-social-cursor'));

    if (glow || dot || ring) {
      let mouseX = window.innerWidth / 2;
      let mouseY = window.innerHeight / 2;
      let ringX = mouseX;
      let ringY = mouseY;
      let cursorActive = false;
      let lastSparkAt = 0;
      let lastSparkX = mouseX;
      let lastSparkY = mouseY;

      // Fixed 12-node social reaction spark pool (heart, reel-play, bubble, star)
      let sparkPool = [];
      let sparkIndex = 0;
      if (socialMode) {
        const layer = document.createElement('div');
        layer.className = 'social-spark-layer';
        layer.setAttribute('aria-hidden', 'true');
        const icons = [
          { color: '#ec4899', svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 20.5 4.2 13a5.2 5.2 0 0 1 7.4-7.4l.4.5.4-.5A5.2 5.2 0 0 1 19.8 13L12 20.5Z"/></svg>' },
          { color: '#0ea5e9', svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>' },
          { color: '#6366f1', svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>' },
          { color: '#10b981', svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="m12 2.5 2.4 6.1 6.1 2.4-6.1 2.4L12 19.5l-2.4-6.1-6.1-2.4 6.1-2.4L12 2.5Z"/></svg>' },
        ];
        for (let i = 0; i < 12; i += 1) {
          const item = icons[i % icons.length];
          const node = document.createElement('span');
          node.className = 'social-spark';
          node.style.color = item.color;
          node.innerHTML = item.svg;
          layer.appendChild(node);
          sparkPool.push(node);
        }
        document.body.appendChild(layer);
      }

      const emitSpark = (x, y, forceBurst) => {
        if (!sparkPool.length) return;
        const count = forceBurst ? 3 : 1;
        for (let i = 0; i < count; i += 1) {
          const node = sparkPool[sparkIndex % sparkPool.length];
          sparkIndex += 1;
          const dx = (Math.random() - 0.5) * (forceBurst ? 56 : 30);
          const sr = (Math.random() - 0.5) * 24;
          node.style.setProperty('--sx', `${x + (forceBurst ? (Math.random() - 0.5) * 16 : 0)}px`);
          node.style.setProperty('--sy', `${y + (forceBurst ? (Math.random() - 0.5) * 12 : 0)}px`);
          node.style.setProperty('--dx', `${dx.toFixed(1)}px`);
          node.style.setProperty('--sr', `${sr.toFixed(1)}deg`);
          node.classList.remove('is-popping');
          void node.offsetWidth;
          node.classList.add('is-popping');
        }
      };

      const activateCursor = () => {
        if (cursorActive) return;
        cursorActive = true;
        root.classList.add('has-cursor');
        if (dot) dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
        if (ring) ring.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
      };

      window.addEventListener(
        'pointermove',
        (event) => {
          mouseX = event.clientX;
          mouseY = event.clientY;
          if (!cursorActive) {
            ringX = mouseX;
            ringY = mouseY;
            activateCursor();
          }
          if (glow) {
            glow.style.setProperty('--mx', `${mouseX}px`);
            glow.style.setProperty('--my', `${mouseY}px`);
          }
          if (dot) dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;

          if (socialMode) {
            const now = performance.now();
            const dist = Math.hypot(mouseX - lastSparkX, mouseY - lastSparkY);
            if (now - lastSparkAt > 95 && dist > 38) {
              lastSparkAt = now;
              lastSparkX = mouseX;
              lastSparkY = mouseY;
              emitSpark(mouseX, mouseY, false);
            }
          }
        },
        { passive: true }
      );

      if (socialMode) {
        window.addEventListener(
          'pointerdown',
          (event) => {
            if (event.button === 0) emitSpark(event.clientX, event.clientY, true);
          },
          { passive: true }
        );
      }

      const deactivateCursor = () => {
        cursorActive = false;
        root.classList.remove('has-cursor');
      };
      window.addEventListener('blur', deactivateCursor);
      document.documentElement.addEventListener('mouseleave', deactivateCursor);

      if (ring) {
        let rafPending = true;
        const animateRing = () => {
          if (cursorActive) {
            ringX += (mouseX - ringX) * 0.22;
            ringY += (mouseY - ringY) * 0.22;
            ring.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0)`;
          }
          if (rafPending) requestAnimationFrame(animateRing);
        };
        requestAnimationFrame(animateRing);

        const interactive = 'a, button, summary, input, textarea, select, [data-cursor-hover]';
        document.querySelectorAll(interactive).forEach((el) => {
          el.addEventListener('mouseenter', () => ring.classList.add('is-hover'));
          el.addEventListener('mouseleave', () => ring.classList.remove('is-hover'));
        });
      }
    }
  }

  // Subtle pointer tilt for hero product cards
  document.querySelectorAll('[data-tilt]').forEach((card) => {
    if (!finePointer || reduceMotion) return;
    const strength = Number(card.getAttribute('data-tilt')) || 6;
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `perspective(1100px) rotateX(${(-py * strength).toFixed(2)}deg) rotateY(${(px * strength).toFixed(2)}deg) translateY(-2px)`;
    });
    card.addEventListener('pointerleave', () => {
      card.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg) translateY(0)';
    });
  });

  // Fixed GPU-composited scroll progress indicator
  if (!reduceMotion && document.body && document.documentElement.scrollHeight > window.innerHeight * 1.25) {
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
      progressEl.style.setProperty('--scroll-progress', ratio.toFixed(4));
    };
    updateProgress();
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateProgress);
      }
    }, { passive: true });
  }

  // Interactive category filters (used on Ennvo Journal & guides)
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

  // Interactive founding & build timeline steps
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

  // Keep copyright years current
  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });
})();
