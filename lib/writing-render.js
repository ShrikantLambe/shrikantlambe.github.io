// lib/writing-render.js
//
// Browser-only render module for the Writing section. Same non-ESM
// constraint as lib/writing-data.js: a plain script loaded via
// <script defer>, exposing itself as a single global (window.WritingRender)
// rather than an ES module export. Consumes SeriesView objects produced by
// window.Writing.getSeries() — see lib/writing-data.js for that shape.

(function () {
  const PLATFORM_LABELS = { substack: 'Substack', medium: 'Medium', linkedin: 'LinkedIn' };

  /** Falls back to Title-casing an unknown platform key rather than hiding it. */
  function platformLabel(key) {
    if (PLATFORM_LABELS[key]) return PLATFORM_LABELS[key];
    return key.charAt(0).toUpperCase() + key.slice(1);
  }

  function reducedMotionPreferred() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function arrowSpan(symbol) {
    const span = document.createElement('span');
    span.className = 'arr';
    span.textContent = symbol;
    return span;
  }

  /** "series · 5 of 6 published" or "series · complete · 8 parts". */
  function eyebrowText(seriesView) {
    if (seriesView.status === 'complete') {
      return `series · complete · ${seriesView.plannedParts} parts`;
    }
    return `series · ${seriesView.publishedCount} of ${seriesView.plannedParts} published`;
  }

  /**
   * Dot/segment progress row: one dot per plannedParts, filled for every
   * published part. The fill-in is a presentational transition only —
   * under prefers-reduced-motion the dots render directly in their final
   * state (no staggered class toggle, no transition at all, per the CSS's
   * @media (prefers-reduced-motion: no-preference) scoping), so there is
   * nothing to animate and nothing to disable separately here.
   */
  function buildProgressRow(seriesView) {
    const total = seriesView.plannedParts;
    const filledCount = seriesView.publishedCount;

    const row = document.createElement('div');
    row.className = 'series-progress';
    // role="img" so assistive tech announces the aria-label as one unit
    // instead of iterating N empty, content-less <span> dots.
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `${filledCount} of ${total} parts published`);

    const reduceMotion = reducedMotionPreferred();
    const dots = [];
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      if (reduceMotion && i < filledCount) dot.classList.add('filled');
      row.appendChild(dot);
      dots.push(dot);
    }

    if (!reduceMotion) {
      requestAnimationFrame(() => {
        dots.forEach((dot, i) => {
          if (i < filledCount) setTimeout(() => dot.classList.add('filled'), i * 70);
        });
      });
    }

    return row;
  }

  /** Numbered chip track grouped by seriesView.stages. */
  function buildStageTrack(seriesView) {
    const track = document.createElement('div');
    track.className = 'stage-track';

    (seriesView.stages || []).forEach((stage) => {
      const group = document.createElement('div');
      group.className = 'stage-group';

      const label = document.createElement('div');
      label.className = 'stage-label';
      label.textContent = stage.label;
      group.appendChild(label);

      const chips = document.createElement('div');
      chips.className = 'stage-chips';

      (stage.parts || []).forEach((partNum) => {
        const partView = seriesView.parts.find((p) => p.part === partNum);
        if (!partView) return; // defensive: an unknown part number in a stage is skipped, not a crash

        if (partView.published) {
          const a = document.createElement('a');
          a.className = 'stage-chip published';
          a.href = partView.canonicalUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = `Part ${partView.part}`;
          a.setAttribute('aria-label', `Part ${partView.part}: ${partView.title}`);
          chips.appendChild(a);
        } else {
          const span = document.createElement('span');
          span.className = 'stage-chip muted';
          span.textContent = `Part ${partView.part} · coming soon`;
          chips.appendChild(span);
        }
      });

      group.appendChild(chips);
      track.appendChild(group);
    });

    return track;
  }

  /**
   * Two CTAs: a link to the series hub guide, and a direct deep link into
   * the most relevant published part — the latest one if the series has a
   * published part at all (in-progress or complete), falling back to the
   * first part so this still renders something sane for a series with no
   * published parts yet (not the case in today's data, but cheap to not
   * crash on).
   */
  function buildCtas(seriesView) {
    const wrap = document.createElement('div');
    wrap.className = 'series-ctas';

    const hubLink = document.createElement('a');
    hubLink.className = 'btn series-cta';
    hubLink.href = seriesView.hubPath;
    hubLink.append('Read the series guide ', arrowSpan('→'));
    wrap.appendChild(hubLink);

    const target = seriesView.latestPart || seriesView.firstPart;
    if (target && target.published) {
      const partLink = document.createElement('a');
      partLink.className = 'btn primary series-cta';
      partLink.href = target.canonicalUrl;
      partLink.target = '_blank';
      partLink.rel = 'noopener noreferrer';
      const label = seriesView.latestPart ? `Read Part ${target.part} ` : `Start with Part ${target.part} `;
      partLink.append(label, arrowSpan('↗'));
      wrap.appendChild(partLink);
    }

    return wrap;
  }

  /**
   * Total minutes across every published part, and the union of platform
   * names available across them — union, not just latestPart's links,
   * since that's safer even though in practice every published part in a
   * series shares the same platform set.
   */
  function buildFooter(seriesView) {
    const published = seriesView.parts.filter((p) => p.published);
    const totalMinutes = published.reduce((sum, p) => sum + (p.readMinutes || 0), 0);

    const platforms = new Set();
    published.forEach((p) => {
      if (!p.links) return;
      Object.keys(p.links).forEach((key) => platforms.add(key));
    });
    const platformNames = [...platforms].map(platformLabel);

    const footer = document.createElement('div');
    footer.className = 'series-footer';

    const readTime = document.createElement('span');
    readTime.textContent = `${totalMinutes} min total`;
    footer.appendChild(readTime);

    if (platformNames.length) {
      const sep = document.createElement('span');
      sep.className = 'series-footer-sep';
      sep.textContent = '·';
      footer.appendChild(sep);

      const platformsEl = document.createElement('span');
      platformsEl.textContent = platformNames.join(', ');
      footer.appendChild(platformsEl);
    }

    return footer;
  }

  /** The outer card element is not itself a link — only the stage chips and
   * the two CTAs inside it are. id="series-${seriesView.id}" is a pinned
   * interface: Tasks 6 and 8 anchor-link to this exact id pattern. */
  function buildSeriesCard(seriesView) {
    const card = document.createElement('article');
    card.className = 'series-card';
    card.id = `series-${seriesView.id}`;
    card.dataset.accent = seriesView.accent === 'secondary' ? 'secondary' : 'primary';

    const eyebrow = document.createElement('div');
    eyebrow.className = 'series-eyebrow';
    eyebrow.textContent = eyebrowText(seriesView);
    card.appendChild(eyebrow);

    const title = document.createElement('h3');
    title.className = 'series-title';
    title.textContent = seriesView.title;
    card.appendChild(title);

    const promise = document.createElement('p');
    promise.className = 'series-promise';
    promise.textContent = seriesView.promise;
    card.appendChild(promise);

    card.appendChild(buildProgressRow(seriesView));
    card.appendChild(buildStageTrack(seriesView));
    card.appendChild(buildCtas(seriesView));
    card.appendChild(buildFooter(seriesView));

    return card;
  }

  /**
   * Builds the two series cards as DOM nodes and appends them to container.
   * Clears any previous content first so a re-render (e.g. a future caller)
   * doesn't duplicate cards.
   */
  function renderSeriesShelf(container, seriesViews) {
    if (!container) return;
    container.innerHTML = '';
    (seriesViews || []).forEach((seriesView) => {
      container.appendChild(buildSeriesCard(seriesView));
    });
  }

  /**
   * Article.links has no precomputed canonicalUrl (that field only exists
   * on the PartView shape produced inside getSeries/publishedPartView) —
   * so it's derived here the same way: the link under article.canonical,
   * falling back to the first available link if that key is missing.
   */
  function articleUrl(article) {
    if (!article.links) return undefined;
    return article.links[article.canonical] ?? Object.values(article.links)[0];
  }

  /**
   * One Latest card, reusing the existing .post/.p-top/.p-title/.p-excerpt
   * classes. The outer element is a <div>, not an <a> like the old
   * hardcoded .post-list entries: a card can carry two distinct links (the
   * optional in-page series badge, and the out-to-the-article title), and
   * nesting an <a> inside an <a> is invalid HTML — browsers silently close
   * the outer anchor at the inner one, breaking the click target. So the
   * title itself carries the external link (.p-title[href] gets
   * display:block in CSS so its margin-bottom still behaves like the old
   * div did), and the series badge is its own sibling <a>.
   */
  function buildLatestCard(article, seriesViews) {
    const post = document.createElement('div');
    post.className = 'post';

    const top = document.createElement('div');
    top.className = 'p-top';
    const meta = document.createElement('span');
    meta.textContent = `${window.Writing.formatDate(article)} · ${article.readMinutes} min`;
    top.appendChild(meta);
    post.appendChild(top);

    if (article.series) {
      const seriesView = (seriesViews || []).find((s) => s.id === article.series);
      if (seriesView) {
        const badge = document.createElement('a');
        badge.className = 'series-badge';
        badge.href = `#series-${article.series}`;
        badge.textContent = `Part ${article.part}/${seriesView.plannedParts} · ${seriesView.shortTitle}`;
        post.appendChild(badge);
      }
    }

    const title = document.createElement('a');
    title.className = 'p-title';
    const url = articleUrl(article);
    if (url) {
      title.href = url;
      title.target = '_blank';
      title.rel = 'noopener noreferrer';
    }
    title.textContent = article.title;
    post.appendChild(title);

    const excerpt = document.createElement('div');
    excerpt.className = 'p-excerpt';
    excerpt.textContent = article.summary || '';
    post.appendChild(excerpt);

    // The old hardcoded .post-list cards were a single <a> wrapping the
    // whole card, so the entire box — not just the title text — was one
    // click target. Converting the outer element to a <div> (to avoid
    // nesting an <a> inside an <a>, see the function comment above)
    // otherwise regresses that: .post:hover's padding-left shift still
    // invites a click anywhere on the box, but only the title text would
    // actually navigate. Restore full-card delegation here: a click
    // anywhere on the card forwards to the title link's own click, unless
    // it originated inside the title itself (already the real anchor —
    // let it handle its own click natively, don't double-fire) or inside
    // the series badge (which must keep navigating to its own target, the
    // series card, not the article).
    post.addEventListener('click', (event) => {
      if (event.target.closest('.series-badge')) return;
      if (event.target.closest('.p-title')) return;
      title.click();
    });

    return post;
  }

  /**
   * Renders the N most-recent articles (as produced by
   * window.Writing.getLatest) into container. seriesViews is the same
   * array already computed for renderSeriesShelf — passed alongside rather
   * than recomputed, so a Latest card with article.series set can look up
   * that series' plannedParts/shortTitle for its badge.
   */
  function renderLatest(container, latestArticles, seriesViews) {
    if (!container) return;
    container.innerHTML = '';
    (latestArticles || []).forEach((article) => {
      container.appendChild(buildLatestCard(article, seriesViews));
    });
  }

  window.WritingRender = { renderSeriesShelf, renderLatest };
})();
