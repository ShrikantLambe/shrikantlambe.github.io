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

  /**
   * One small monochrome inline SVG per known platform (currentColor fill/
   * stroke, so --fg-2/--accent control color through normal CSS
   * inheritance/hover — see .platform-badge in styles.css). These are
   * simplified glyphs, not pixel-accurate brand marks: Substack's three
   * bars + rounded "flag" base, Medium's circle-plus-two-ellipses mark,
   * and a boxed "in" monogram for LinkedIn. PLATFORM_ICON_DEFAULT covers
   * any platform key in the data this map doesn't know about yet, so a
   * new link type in content/articles.json renders a generic external-
   * link glyph instead of nothing.
   */
  const PLATFORM_ICONS = {
    substack:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="3.6" fill="currentColor"/><rect x="3" y="8.4" width="18" height="3.6" fill="currentColor"/><path d="M3 14.4h18v2a9 9 0 0 1-18 0z" fill="currentColor"/></svg>',
    medium:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="7" cy="12" r="6" fill="currentColor"/><ellipse cx="15.5" cy="12" rx="4" ry="6" fill="currentColor" opacity="0.75"/><ellipse cx="20.5" cy="12" rx="1.4" ry="6" fill="currentColor" opacity="0.5"/></svg>',
    linkedin:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="7.6" cy="8" r="1.6" fill="currentColor"/><rect x="6.3" y="10.6" width="2.6" height="7.6" fill="currentColor"/><path d="M11.6 10.6h2.5v1.3c.6-1 1.7-1.6 3-1.6 2.3 0 3.3 1.5 3.3 4v5h-2.6v-4.4c0-1.3-.4-2.1-1.5-2.1-1 0-1.6.7-1.8 1.3-.1.2-.1.5-.1.9v4.3h-2.6z" fill="currentColor"/></svg>',
  };
  const PLATFORM_ICON_DEFAULT =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';

  function platformIcon(key) {
    return PLATFORM_ICONS[key] || PLATFORM_ICON_DEFAULT;
  }

  /**
   * One small badge per platform present in article.links — each an <a>
   * pointing straight at that platform's own URL (not the canonical/title
   * URL other card links use), labeled for assistive tech via
   * aria-label="Read on ${Platform}" since the icon alone carries no
   * accessible name. Always returns an element (even if empty, when an
   * article somehow has no links) so callers can unconditionally append
   * the result rather than null-check it.
   */
  function renderPlatformBadges(article) {
    const wrap = document.createElement('div');
    wrap.className = 'platform-badges';
    const links = article.links || {};
    Object.keys(links).forEach((key) => {
      const url = links[key];
      if (!url) return;
      const a = document.createElement('a');
      a.className = 'platform-badge';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', `Read on ${platformLabel(key)}`);
      a.innerHTML = platformIcon(key);
      wrap.appendChild(a);
    });
    return wrap;
  }

  /**
   * "Featured in ${outlet} ↗" linking to press.url — only when
   * article.press?.url is set. No article in today's real data has this
   * set (the press mention isn't published yet), so this returns null and
   * nothing renders; that's the correct, expected state, not a bug. Written
   * so it activates automatically the moment an article gets a real
   * press.url, with no other code change needed.
   */
  function buildPressBadge(article) {
    if (!article.press || !article.press.url) return null;
    const a = document.createElement('a');
    a.className = 'press-badge';
    a.href = article.press.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.append(`Featured in ${article.press.outlet} `, arrowSpan('↗'));
    return a;
  }

  /**
   * The right-hand cluster of a card's .p-top row: date/read-time, then
   * (only when set) "· also in ${mediumPublication}", then the platform
   * badges — grouped in one flex container so they read as one unit at
   * the row's end regardless of whether the row's other side holds a
   * .p-cat (Archive) or nothing (Latest).
   */
  function buildMetaGroup(article) {
    const group = document.createElement('div');
    group.className = 'p-meta-group';

    const meta = document.createElement('span');
    meta.className = 'p-date';
    meta.textContent = `${window.Writing.formatDate(article)} · ${article.readMinutes} min`;
    group.appendChild(meta);

    if (article.mediumPublication) {
      const pub = document.createElement('span');
      pub.className = 'p-pub';
      pub.textContent = `· also in ${article.mediumPublication}`;
      group.appendChild(pub);
    }

    group.appendChild(renderPlatformBadges(article));

    return group;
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
    top.appendChild(buildMetaGroup(article));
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

    const press = buildPressBadge(article);
    if (press) post.appendChild(press);

    // The old hardcoded .post-list cards were a single <a> wrapping the
    // whole card, so the entire box — not just the title text — was one
    // click target. Converting the outer element to a <div> (to avoid
    // nesting an <a> inside an <a>, see the function comment above)
    // otherwise regresses that: .post:hover's padding-left shift still
    // invites a click anywhere on the box, but only the title text would
    // actually navigate. Restore full-card delegation here: a click
    // anywhere on the card forwards to the title link's own click — unless
    // it originated inside *any* anchor (the title itself, the series
    // badge, a platform badge, or the press badge), in which case that
    // anchor already handles its own navigation natively and must not also
    // trigger a forwarded click on the title. This is deliberately a
    // closest('a') check rather than a per-class allowlist: Task 8 adds two
    // more real links inside the card (platform badges, press badge) and a
    // class-by-class exception list would need updating again for the next
    // one.
    post.addEventListener('click', (event) => {
      if (event.target.closest('a')) return;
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

  /**
   * One Archive list item. Reuses the same .post/.p-top/.p-title/.p-excerpt
   * classes as the Latest cards (see buildLatestCard above) plus the
   * .p-cat topic tag the old hardcoded .post-list items used to show, so
   * the Archive reads as a continuation of that visual language rather
   * than a new one. No seriesViews lookup here (renderArchive isn't handed
   * seriesViews — see lib/writing-render.js's renderArchive signature) so,
   * unlike buildLatestCard, there is no series badge; article.series is
   * still read by the "Series only" filter in renderArchive, just not
   * rendered on the card itself.
   */
  function buildArchiveItem(article) {
    const post = document.createElement('div');
    post.className = 'post archive-item';

    const top = document.createElement('div');
    top.className = 'p-top';
    const cat = document.createElement('span');
    cat.className = 'p-cat';
    cat.textContent = article.topic || '';
    top.appendChild(cat);
    top.appendChild(buildMetaGroup(article));
    post.appendChild(top);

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

    const press = buildPressBadge(article);
    if (press) post.appendChild(press);

    // Same full-card click delegation as buildLatestCard: any anchor
    // (title, platform badge, press badge) handles its own click; a click
    // elsewhere on the card forwards to the title.
    post.addEventListener('click', (event) => {
      if (event.target.closest('a')) return;
      title.click();
    });

    return post;
  }

  /** Builds one filter chip as a real button, matching the Projects
   * section's existing .chip/.chip.active visual pattern exactly (see
   * styles.css ~211-215) but wired for click only — no localStorage; the
   * Archive's selection lives in the URL instead (renderArchive's job). */
  function buildChip(label, isActive, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (isActive ? ' active' : '');
    btn.setAttribute('aria-pressed', String(isActive));
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  /**
   * Renders the filterable Archive: "All" + one chip per topic (each
   * labeled with its count from archive.topicCounts) plus an independent
   * "Series only" toggle, a year-grouped list of every matching article
   * (newest first — archive.items is already sorted that way by
   * window.Writing.getArchive), and a "Show all N →" control that reveals
   * anything past the first 8 by toggling a class rather than animating
   * height (see styles.css .archive-hidden / #archive-list.expanded — no
   * reflow jank to verify, just a display swap).
   *
   * initialTopic is the raw `?topic=` query value (or null) as read by the
   * caller in index.html's bootstrap script; resolving it against the real
   * topic list (via window.Writing.resolveTopicFilter) happens in here, so
   * an unknown/garbage value falls back to "All" showing the full list
   * rather than an empty filtered state.
   *
   * Topic order is alphabetical (Object.keys(topicCounts) is otherwise
   * just first-seen order from the merged article array, which isn't a
   * meaningful UI ordering) — a judgment call the brief didn't pin down.
   *
   * The "Series only" toggle is intentionally NOT reflected into the URL
   * (only ?topic= is, per the brief's own Step 6 cases) — it's transient
   * UI state that resets to off on reload, same as "expanded" does.
   */
  function renderArchive(container, archive, initialTopic) {
    if (!container) return;
    const filtersEl = container.querySelector('#archive-filters');
    const listEl = container.querySelector('#archive-list');
    const showAllBtn = container.querySelector('#archive-show-all');
    const eyebrowEl = container.querySelector('.archive-eyebrow');
    if (!filtersEl || !listEl || !showAllBtn) return;

    const items = archive.items || [];
    const topicCounts = archive.topicCounts || {};
    const topics = Object.keys(topicCounts).sort((a, b) => a.localeCompare(b));

    let activeTopic = window.Writing.resolveTopicFilter(initialTopic, topics);
    let seriesOnly = false;
    let expanded = false;

    const VISIBLE_COUNT = 8;

    function updateUrl() {
      const url = new URL(window.location.href);
      if (activeTopic === 'All') {
        url.searchParams.delete('topic');
      } else {
        url.searchParams.set('topic', activeTopic);
      }
      history.replaceState(null, '', url);
    }

    function filteredItems() {
      return items.filter(
        (a) => (activeTopic === 'All' || a.topic === activeTopic) && (!seriesOnly || a.series)
      );
    }

    // Built once, below, then only ever mutated in place (class/aria-pressed
    // toggles via updateChipStates) — never torn down and recreated on a
    // click. Rebuilding the row via innerHTML = '' on every click (an
    // earlier version of this function did exactly that) destroys the
    // clicked <button> itself, so the browser drops focus to <body>; the
    // Playwright check this brief asks for (click a chip, then Tab+Enter to
    // another) caught it immediately — Tab from a torn-down button doesn't
    // land on "the next chip visually after the one just clicked", it lands
    // wherever the browser's default focus order picks up from <body>.
    // Keeping the same DOM nodes across state changes is what the Projects
    // section's own chip script (search index.html for "Filter chips") also
    // relies on, for the same reason.
    const chipEntries = [];

    function buildChips() {
      const allBtn = buildChip('All', activeTopic === 'All', () => {
        activeTopic = 'All';
        expanded = false;
        updateUrl();
        updateChipStates();
        renderList();
      });
      filtersEl.appendChild(allBtn);
      chipEntries.push({ isActive: () => activeTopic === 'All', btn: allBtn });

      topics.forEach((topic) => {
        const btn = buildChip(`${topic} (${topicCounts[topic]})`, activeTopic === topic, () => {
          activeTopic = topic;
          expanded = false;
          updateUrl();
          updateChipStates();
          renderList();
        });
        filtersEl.appendChild(btn);
        chipEntries.push({ isActive: () => activeTopic === topic, btn });
      });

      const seriesBtn = buildChip('Series only', seriesOnly, () => {
        seriesOnly = !seriesOnly;
        expanded = false;
        updateChipStates();
        renderList();
      });
      filtersEl.appendChild(seriesBtn);
      chipEntries.push({ isActive: () => seriesOnly, btn: seriesBtn });
    }

    function updateChipStates() {
      chipEntries.forEach(({ isActive, btn }) => {
        const active = isActive();
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    function renderList() {
      listEl.innerHTML = '';
      const filtered = filteredItems();

      if (!filtered.length) {
        const empty = document.createElement('p');
        empty.className = 'archive-empty';
        empty.textContent = 'No articles match this filter.';
        listEl.appendChild(empty);
      }

      let lastYear = null;
      filtered.forEach((article, index) => {
        const hidden = index >= VISIBLE_COUNT;
        const year = new Date(article.date).getUTCFullYear();
        if (year !== lastYear) {
          const divider = document.createElement('div');
          divider.className = 'year-divider' + (hidden ? ' archive-hidden' : '');
          divider.textContent = String(year);
          listEl.appendChild(divider);
          lastYear = year;
        }
        const item = buildArchiveItem(article);
        if (hidden) item.classList.add('archive-hidden');
        listEl.appendChild(item);
      });

      listEl.classList.toggle('expanded', expanded);

      if (filtered.length > VISIBLE_COUNT) {
        showAllBtn.hidden = false;
        showAllBtn.textContent = expanded ? 'Show less' : `Show all ${filtered.length} →`;
        showAllBtn.setAttribute('aria-expanded', String(expanded));
      } else {
        showAllBtn.hidden = true;
      }
    }

    showAllBtn.addEventListener('click', () => {
      expanded = !expanded;
      renderList();
    });

    if (eyebrowEl) {
      eyebrowEl.textContent = `archive · ${items.length} essay${items.length === 1 ? '' : 's'}`;
    }

    buildChips();
    renderList();
  }

  /**
   * Fills in the left .nl-card's dynamic bits: the three .nl-stat numbers
   * (by id — see the static markup in index.html) and the "As published
   * in" strip. Everything else in the card (brand, tagline, intro
   * paragraph, Substack/LinkedIn subscribe links, the two in-page series
   * links) is static markup in index.html and isn't touched here — it
   * doesn't depend on fetched data, only the stats and the distinct
   * mediumPublication list do.
   *
   * mediumPublications is de-duped again here (on top of whatever the
   * caller already did) as a defensive no-op: cheap, and it means this
   * function can't visibly show a repeated name even if a future caller's
   * dedup logic has a bug.
   */
  function renderNewsletterCard(container, stats, mediumPublications) {
    if (!container) return;

    const essaysEl = container.querySelector('#nl-stat-essays');
    if (essaysEl) essaysEl.textContent = String(stats.essays);

    const platformsEl = container.querySelector('#nl-stat-platforms');
    if (platformsEl) platformsEl.textContent = String(stats.platforms);

    const seriesEl = container.querySelector('#nl-stat-series');
    if (seriesEl) seriesEl.textContent = String(stats.series);

    const pubsEl = container.querySelector('#nl-publications');
    if (!pubsEl) return;
    pubsEl.innerHTML = '';

    const distinct = [...new Set((mediumPublications || []).filter(Boolean))];
    if (!distinct.length) return;

    const label = document.createElement('span');
    label.className = 'nl-pub-label';
    label.textContent = 'As published in';
    pubsEl.appendChild(label);

    const names = document.createElement('span');
    names.className = 'nl-pub-names';
    names.textContent = distinct.join(' · ');
    pubsEl.appendChild(names);
  }

  window.WritingRender = {
    renderSeriesShelf,
    renderLatest,
    renderArchive,
    renderPlatformBadges,
    renderNewsletterCard,
  };
})();
