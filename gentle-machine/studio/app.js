// Renders window.LOG (written by scripts/build.js) into the page.

(function () {
  const LOG = window.LOG;
  const $ = (id) => document.getElementById(id);
  const projects = Object.fromEntries(LOG.projects.map((p) => [p.slug, p]));
  const CATEGORY_LABELS = { art: 'Art', music: 'Music' };
  const COLLAPSED_CHIPS = 16;

  const state = { project: null, category: null, showHidden: false, publicOnly: false, allProjects: false };
  try {
    state.showHidden = localStorage.getItem('studioLog.showHidden') === '1';
    state.publicOnly = localStorage.getItem('studioLog.publicOnly') === '1';
  } catch {}
  if (!LOG.private) state.publicOnly = false;
  // In the private preview, count what's shown: everything, or only public items.
  const projectCount = (p) => (state.publicOnly ? p.publicCount : p.count);

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const parseDate = (d) => new Date(d + 'T12:00:00');
  const fmt = (d, opts) => parseDate(d).toLocaleDateString('en-US', opts);
  const shortDate = (d) => fmt(d, { month: 'short', day: 'numeric' });
  const longShortDate = (d) => fmt(d, { month: 'short', day: 'numeric', year: 'numeric' });
  const duration = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
  const isShown = (i) => state.showHidden || !i.hidden;

  function visibleItems(day) {
    return day.items.filter(
      (i) => isShown(i) && (!state.publicOnly || i.public) && (!state.project || i.project === state.project) && (!state.category || i.category === state.category)
    );
  }

  // ---- header ----
  function renderStats() {
    const all = LOG.days.flatMap((d) => d.items).filter((i) => !i.hidden);
    const pieces = all.filter((i) => i.thumb).length;
    const tracks = all.filter((i) => i.audio).length;
    const dates = LOG.days.map((d) => d.date).sort();
    const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    const parts = [n(dates.length, 'day')];
    if (pieces) parts.push(n(pieces, 'piece'));
    if (tracks) parts.push(n(tracks, 'track'));
    parts.push(n(LOG.projects.length, 'project'));
    if (dates.length) parts.push(`${longShortDate(dates[0])} – ${longShortDate(dates.at(-1))}`);
    if (LOG.private) parts.push(`${all.filter((i) => i.public).length} approved for public`);
    $('stats').textContent = dates.length ? parts.join(' · ') : 'Nothing logged yet';
    $('builtAt').textContent = `Built ${new Date(LOG.builtAt).toLocaleString()}${LOG.private ? ' · private preview' : ''}`;
  }

  // ---- activity strip ----
  function level(n) {
    return n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
  }

  function renderActivity() {
    const counts = {};
    const allCounts = {};
    const hasAudio = {};
    for (const day of LOG.days) {
      const visible = visibleItems(day);
      counts[day.date] = visible.length;
      allCounts[day.date] = day.items.filter(isShown).length;
      hasAudio[day.date] = visible.some((i) => i.audio);
    }

    const dates = LOG.days.map((d) => d.date).sort();
    if (!dates.length) return;
    const start = parseDate(dates[0]);
    start.setDate(start.getDate() - start.getDay()); // back to Sunday
    const end = parseDate(LOG.builtAt.slice(0, 10) > dates.at(-1) ? LOG.builtAt.slice(0, 10) : dates.at(-1));

    const grid = [];
    const months = [];
    let lastMonth = -1;
    let week = 0;
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1), week += d.getDay() === 0 ? 1 : 0) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (d.getDay() === 0 && d.getMonth() !== lastMonth && (d.getDate() <= 7 || week === 0)) {
        // A month that starts within 3 weeks of the previous label would overlap it, so it replaces it.
        const crowded = months.length && week - months.at(-1).week < 3;
        if (crowded) months.pop();
        const label = d.getMonth() === 0 || week === 0 || (crowded && months.length === 0) ? fmt(iso, { month: 'short', year: 'numeric' }) : fmt(iso, { month: 'short' });
        months.push({ week, html: `<span style="grid-column:${week + 1}">${label}</span>` });
        lastMonth = d.getMonth();
      }
      const n = counts[iso] ?? 0;
      const all = allCounts[iso] ?? 0;
      const dim = (state.project || state.category) && !n && all ? ' dim' : '';
      const audio = hasAudio[iso] ? ' has-audio' : '';
      const label = `${fmt(iso, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · ${all} item${all === 1 ? '' : 's'}`;
      grid.push(
        all
          ? `<i class="l${level(n || (dim ? all : 0))}${dim}${audio}" data-date="${iso}" title="${esc(label)}"></i>`
          : `<i title="${esc(label)}"></i>`
      );
    }
    $('activityGrid').innerHTML = grid.join('');
    $('activityMonths').innerHTML = months.map((m) => m.html).join('');
  }

  function scrollActivityToLatest() {
    const s = document.querySelector('.activity-scroll');
    s.scrollLeft = s.scrollWidth;
  }

  $('activityGrid').addEventListener('click', (e) => {
    const date = e.target.dataset?.date;
    if (!date) return;
    let card = document.getElementById('day-' + date);
    if (!card && (state.project || state.category)) {
      state.project = null;
      state.category = null;
      render();
      card = document.getElementById('day-' + date);
    }
    if (!card) return;
    card.classList.add('in');
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1500);
  });

  // ---- filters ----
  function renderCategoryTabs() {
    if (LOG.categories.length < 2) return;
    const tab = (cat, label) =>
      `<button class="seg${state.category === cat ? ' current' : ''}" data-category="${cat ?? ''}">${label}</button>`;
    $('categoryTabs').innerHTML = [tab(null, 'Everything'), ...LOG.categories.map((c) => tab(c, CATEGORY_LABELS[c] ?? c))].join('');
  }

  function renderChips() {
    const chip = (slug, name, n) =>
      `<button class="chip${state.project === slug ? ' current' : ''}" data-project="${slug ?? ''}">${esc(name)}${n != null ? `<span class="n">${n}</span>` : ''}</button>`;
    const eligible = LOG.projects.filter(
      (p) => (state.publicOnly ? p.publicCount : p.count || state.showHidden) && (!state.category || p.kinds.includes(state.category))
    );
    let shown = eligible;
    if (!state.allProjects && eligible.length > COLLAPSED_CHIPS) {
      shown = eligible.slice(0, COLLAPSED_CHIPS);
      if (state.project && !shown.some((p) => p.slug === state.project)) shown.push(projects[state.project]);
    }
    const more =
      eligible.length > COLLAPSED_CHIPS
        ? `<button class="chip more" id="moreProjects">${state.allProjects ? 'Show fewer' : `+ ${eligible.length - shown.length} more`}</button>`
        : '';
    $('projectChips').innerHTML = [chip(null, 'All'), ...shown.map((p) => chip(p.slug, p.name, projectCount(p)))].join('') + more;

    const intro = $('projectIntro');
    const p = state.project && projects[state.project];
    intro.hidden = !p;
    if (p) {
      const range = p.first === p.last ? fmt(p.first, { month: 'long', day: 'numeric', year: 'numeric' }) : `${longShortDate(p.first)} – ${longShortDate(p.last)}`;
      intro.innerHTML = `<h2>${esc(p.name)}</h2><p class="meta">${projectCount(p)} items · ${range}</p>${p.note ? `<div class="note">${p.note}</div>` : ''}`;
    }
  }

  function scrollToFilters() {
    window.scrollTo({ top: $('categoryTabs').getBoundingClientRect().top + window.scrollY - 16, behavior: 'smooth' });
  }

  document.addEventListener('click', (e) => {
    const proj = e.target.closest('[data-project]');
    if (proj) {
      const slug = proj.dataset.project || null;
      state.project = state.project === slug ? null : slug;
      render();
      scrollToFilters();
      return;
    }
    const cat = e.target.closest('[data-category]');
    if (cat) {
      state.category = cat.dataset.category || null;
      if (state.project && state.category && !projects[state.project].kinds.includes(state.category)) state.project = null;
      render();
      return;
    }
    if (e.target.closest('#moreProjects')) {
      state.allProjects = !state.allProjects;
      renderChips();
    }
  });

  if (LOG.private && LOG.days.some((d) => d.items.some((i) => i.hidden))) {
    $('hiddenToggle').hidden = false;
    $('showHidden').checked = state.showHidden;
    $('showHidden').addEventListener('change', (e) => {
      state.showHidden = e.target.checked;
      try {
        localStorage.setItem('studioLog.showHidden', state.showHidden ? '1' : '0');
      } catch {}
      render();
    });
  } else {
    state.showHidden = false;
  }

  if (LOG.private) {
    $('publicToggle').hidden = false;
    $('publicOnly').checked = state.publicOnly;
    $('publicOnly').addEventListener('change', (e) => {
      state.publicOnly = e.target.checked;
      try {
        localStorage.setItem('studioLog.publicOnly', state.publicOnly ? '1' : '0');
      } catch {}
      if (state.project && state.publicOnly && !projects[state.project].publicCount) state.project = null;
      render();
    });
  }
  const publicMark = (item) => (LOG.private && item.public ? ' is-public' : '');

  // ---- feed ----
  let lightboxList = [];
  let trackList = [];

  function tile(item, index) {
    const cls = ['tile', item.kind, item.hidden ? 'is-hidden' : ''].join(' ') + publicMark(item);
    const label = item.caption || item.file;
    const badge =
      item.kind === 'video' ? `<span class="badge">${duration(item.duration) || 'video'}</span><span class="play">▶</span>`
      : item.kind === 'blend' ? '<span class="badge">.blend</span>'
      : item.hidden ? '<span class="badge">hidden</span>' : '';
    return `<button class="${cls}" data-index="${index}" title="${esc(label)}"><img src="${item.thumb}" alt="${esc(label)}" loading="lazy" decoding="async">${badge}</button>`;
  }

  function track(item, index) {
    const bars = (item.peaks ?? []).map((v) => `<span style="height:${Math.max(6, Math.round(v * 100))}%"></span>`).join('');
    return `
      <button class="track${item.hidden ? ' is-hidden' : ''}${publicMark(item)}"data-track="${index}" data-id="${esc(item.id)}">
        <span class="tr-play">▶</span>
        <span class="tr-title">${esc(item.caption || item.title)}${item.hidden ? ' <em>(hidden)</em>' : ''}</span>
        <span class="tr-wave">${bars}</span>
        <span class="tr-time">${duration(item.duration)}</span>
      </button>`;
  }

  function renderFeed() {
    lightboxList = [];
    trackList = [];
    const html = [];
    for (const day of LOG.days) {
      const items = visibleItems(day);
      if (!items.length) continue;
      const tiles = items.filter((i) => i.thumb).map((i) => tile(i, lightboxList.push(i) - 1)).join('');
      const tracks = items.filter((i) => i.audio).map((i) => track(i, trackList.push(i) - 1)).join('');
      const listed = items.filter((i) => !i.thumb && !i.audio);
      const tags = [...new Set(items.map((i) => i.project))]
        .map((slug) => `<button class="tag" data-project="${slug}">${esc(projects[slug]?.name ?? slug)}</button>`)
        .join('');
      html.push(`
        <article class="day reveal" id="day-${day.date}">
          <div class="day-head">
            <h2>${fmt(day.date, { month: 'long', day: 'numeric', year: 'numeric' })}</h2>
            <span class="weekday">${fmt(day.date, { weekday: 'long' })}</span>
            <div class="tags">${tags}</div>
          </div>
          ${day.note ? `<div class="note">${day.note}</div>` : ''}
          ${tiles ? `<div class="grid">${tiles}</div>` : ''}
          ${tracks ? `<div class="tracks">${tracks}</div>` : ''}
          ${listed.length ? `<p class="worked-on">Also worked on: ${listed.map((i) => `<span>${esc(i.file)}</span>`).join(', ')}</p>` : ''}
        </article>`);
    }
    $('feed').innerHTML = html.join('') || '<p class="empty-feed">Nothing here yet.</p>';
    observeCards();
    syncTrackRows();
  }

  let observer;
  function observeCards() {
    observer?.disconnect();
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.day').forEach((c) => c.classList.add('in'));
      return;
    }
    observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), observer.unobserve(e.target))),
      { rootMargin: '0px 0px -40px 0px' }
    );
    document.querySelectorAll('.day').forEach((c) => observer.observe(c));
  }

  // ---- audio player ----
  const audio = $('plAudio');
  let nowPlaying = null;

  function playTrack(item) {
    if (nowPlaying?.id === item.id) {
      audio.paused ? audio.play() : audio.pause();
      return;
    }
    nowPlaying = item;
    audio.src = item.audio;
    audio.play().catch(() => {});
    const project = projects[item.project]?.name ?? item.project;
    $('plTitle').textContent = item.caption || item.title;
    $('plMeta').textContent = `${project} · ${longShortDate(item.date)}`;
    $('player').hidden = false;
    document.body.classList.add('has-player');
    syncTrackRows();
  }

  function syncTrackRows() {
    const playing = nowPlaying && !audio.paused;
    $('plToggle').textContent = playing ? '❚❚' : '▶';
    $('plToggle').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    document.querySelectorAll('.track').forEach((row) => {
      const active = nowPlaying && row.dataset.id === nowPlaying.id;
      row.classList.toggle('active', !!active);
      row.querySelector('.tr-play').textContent = active && playing ? '❚❚' : '▶';
      if (!active) row.querySelectorAll('.tr-wave span.on').forEach((b) => b.classList.remove('on'));
    });
    updateProgress();
  }

  function updateProgress() {
    const p = audio.duration ? audio.currentTime / audio.duration : 0;
    $('plFill').style.width = `${p * 100}%`;
    $('plTime').textContent = `${duration(audio.currentTime) || '0:00'} / ${duration(audio.duration || nowPlaying?.duration) || '0:00'}`;
    const row = nowPlaying && document.querySelector(`.track[data-id="${CSS.escape(nowPlaying.id)}"]`);
    if (row) {
      const bars = row.querySelectorAll('.tr-wave span');
      bars.forEach((b, i) => b.classList.toggle('on', i < p * bars.length));
    }
  }

  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('play', syncTrackRows);
  audio.addEventListener('pause', syncTrackRows);
  audio.addEventListener('ended', syncTrackRows);
  audio.addEventListener('loadedmetadata', updateProgress);

  $('feed').addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) return showItem(Number(t.dataset.index));
    const row = e.target.closest('.track');
    if (row) playTrack(trackList[Number(row.dataset.track)]);
  });
  $('plToggle').addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
  $('plClose').addEventListener('click', () => {
    audio.pause();
    audio.removeAttribute('src');
    nowPlaying = null;
    $('player').hidden = true;
    document.body.classList.remove('has-player');
    syncTrackRows();
  });
  $('plProgress').addEventListener('click', (e) => {
    if (!audio.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
  });

  // ---- lightbox ----
  let current = -1;

  function showItem(i) {
    current = (i + lightboxList.length) % lightboxList.length;
    const item = lightboxList[current];
    const project = projects[item.project]?.name ?? item.project;
    if (item.kind === 'video') audio.pause();
    $('lbMedia').innerHTML =
      item.kind === 'video'
        ? `<video src="${item.video}" poster="${item.thumb}" controls autoplay playsinline></video>`
        : `<img src="${item.large || item.thumb}" alt="${esc(item.caption || item.file)}"${item.kind === 'blend' ? ' class="pixel"' : ''}>`;
    const kind = item.kind === 'blend' ? 'Blender file preview' : item.kind;
    $('lbCaption').innerHTML = `
      ${item.caption ? `<div>${esc(item.caption)}</div>` : ''}
      <div class="meta">${current + 1} / ${lightboxList.length} · ${esc(item.file)} · ${esc(project)} · ${longShortDate(item.date)} · ${kind}${item.hidden ? ' · hidden' : ''}${LOG.private ? (item.public ? ' · public' : ' · not public') : ''}</div>
      ${LOG.private ? `<div class="id"><code>${esc(item.id)}</code><button class="copy" data-copy="${esc(item.id)}">Copy ID</button></div>` : ''}`;
    $('lightbox').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    $('lightbox').hidden = true;
    $('lbMedia').innerHTML = '';
    document.body.style.overflow = '';
  }

  function copyId(btn) {
    navigator.clipboard?.writeText(btn.dataset.copy).then(
      () => ((btn.textContent = 'Copied'), setTimeout(() => (btn.textContent = 'Copy ID'), 1200)),
      () => {}
    );
  }

  $('lbClose').addEventListener('click', closeLightbox);
  $('lbPrev').addEventListener('click', () => showItem(current - 1));
  $('lbNext').addEventListener('click', () => showItem(current + 1));
  $('lightbox').addEventListener('click', (e) => {
    if (e.target === $('lightbox')) closeLightbox();
    const copy = e.target.closest('[data-copy]');
    if (copy) copyId(copy);
  });
  // ---- swipe (phones and tablets) ----
  // Left/right moves through every picture in the log; down closes.
  // The picture follows the finger, then slides in from the side it came from.
  const SWIPE = 60;
  let touch = null;
  const lbMedia = $('lbMedia');
  const setDrag = (x, y) => {
    lbMedia.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
    $('lightbox').style.opacity = y > 0 ? String(Math.max(0.4, 1 - y / 400)) : '';
  };
  $('lightbox').addEventListener('touchstart', (e) => {
    // Leave video controls, pinch-zoom and the caption buttons alone
    if (e.touches.length !== 1 || e.target.closest('video, button, a')) return (touch = null);
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, axis: null };
    lbMedia.style.transition = 'none';
  }, { passive: true });
  $('lightbox').addEventListener('touchmove', (e) => {
    if (!touch) return;
    if (e.touches.length !== 1) return ((touch = null), setDrag(0, 0));
    const dx = e.touches[0].clientX - touch.x;
    const dy = e.touches[0].clientY - touch.y;
    if (!touch.axis && Math.hypot(dx, dy) > 10) touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (touch.axis === 'x') setDrag(dx, 0);
    if (touch.axis === 'y' && dy > 0) setDrag(0, dy);
    touch.dx = dx;
    touch.dy = dy;
  }, { passive: true });
  $('lightbox').addEventListener('touchend', () => {
    if (!touch) return;
    const { axis, dx = 0, dy = 0 } = touch;
    touch = null;
    lbMedia.style.transition = '';
    setDrag(0, 0);
    if (axis === 'x' && Math.abs(dx) > SWIPE && lightboxList.length > 1) {
      showItem(current + (dx < 0 ? 1 : -1));
      lbMedia.classList.remove('enter-next', 'enter-prev');
      void lbMedia.offsetWidth; // restart the animation
      lbMedia.classList.add(dx < 0 ? 'enter-next' : 'enter-prev');
    } else if (axis === 'y' && dy > SWIPE * 1.5) {
      closeLightbox();
    }
  });
  $('lightbox').addEventListener('touchcancel', () => ((touch = null), setDrag(0, 0)));

  document.addEventListener('keydown', (e) => {
    if ($('lightbox').hidden) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') showItem(current - 1);
    if (e.key === 'ArrowRight') showItem(current + 1);
  });

  // Tracks have no lightbox, so the player shows their ID for curation instead
  if (LOG.private) {
    const btn = document.createElement('button');
    btn.className = 'pl-copy';
    btn.textContent = 'Copy ID';
    btn.addEventListener('click', () => nowPlaying && ((btn.dataset.copy = nowPlaying.id), copyId(btn)));
    $('plClose').before(btn);
  }

  // Mist parallax, same rates as music.html. The texture tiles every 1024px, so
  // wrapping the offset looks identical but keeps the layers on screen on a long page.
  const MIST_TILE = 1024;
  const mists = [0.2, 0.35, 0.5].map((rate, i) => [document.querySelector('.mist-overlay-' + (i + 1)), rate]);
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    for (const [el, rate] of mists) el.style.transform = `translateY(${-((y * rate) % MIST_TILE)}px)`;
  }, { passive: true });

  function render() {
    renderCategoryTabs();
    renderChips();
    renderActivity();
    renderFeed();
  }

  if (LOG.home?.href) {
    $('homeLink').href = LOG.home.href;
    $('homeLink').textContent = `← ${LOG.home.label || 'Home'}`;
    $('homeLink').hidden = false;
  }

  renderStats();
  render();
  scrollActivityToLatest();
})();
