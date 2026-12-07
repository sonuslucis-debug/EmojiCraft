(() => {
  'use strict';

  const DATA = window.EMOJICRAFT_DATA;
  const THEME_KEY = 'emojicraft.theme';
  const SKINS_KEY = 'emojicraft.skins';
  const RECENT_KEY = 'emojicraft.recent';
  const MAX_RECENT = 10;
  const TONE_NAMES = ['', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'];

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const els = {
    categoryList: $('#category-list'),
    categoryTotal: $('#category-total'),
    skinToggle: $('#skin-toggle'),
    skinHint: $('#skin-hint'),
    search: $('#search'),
    searchClear: $('#search-clear'),
    resultCount: $('#result-count'),
    emojiScroll: $('#emoji-scroll'),
    emojiResults: $('#emoji-results'),
    emptyState: $('#empty-state'),
    emptyText: $('#empty-text'),
    emptyClear: $('#empty-clear'),
    copybarInput: $('#copybar-input'),
    copybarCopy: $('#copybar-copy'),
    copybarClear: $('#copybar-clear'),
    detailEmoji: $('#detail-emoji'),
    detailLabel: $('#detail-label'),
    detailSub: $('#detail-sub'),
    detailStrip: $('#detail-strip'),
    detailCopy: $('#detail-copy'),
    detailAdd: $('#detail-add'),
    detailCodepoints: $('#detail-codepoints'),
    detailShortcode: $('#detail-shortcode'),
    detailHexcode: $('#detail-hexcode'),
    detailVersion: $('#detail-version'),
    detailToneRow: $('#detail-tone-row'),
    detailTone: $('#detail-tone'),
    detailKeywords: $('#detail-keywords'),
    detailKeywordCount: $('#detail-keyword-count'),
    recentGrid: $('#recent-grid'),
    recentEmpty: $('#recent-empty'),
    statusLine: $('#status-line'),
    deviceLine: $('#device-line'),
    emojiVersionStrip: $('#emoji-version-strip'),
    aboutBtn: $('#about-btn'),
    aboutDialog: $('#about-dialog'),
    aboutClose: $('#about-close'),
    aboutOk: $('#about-ok'),
    aboutVersion: $('#about-version'),
    aboutTotal: $('#about-total'),
    aboutData: $('#about-data'),
    aboutPlatform: $('#about-platform'),
    aboutLicense: $('#about-license'),
    toast: $('#toast'),
    toastEmoji: $('#toast-emoji'),
    toastTitle: $('#toast-title'),
    toastDetail: $('#toast-detail'),
  };

  const browserFallback = {
    async copyText(text) {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch {
          // Fall through to the legacy path.
        }
      }
      const area = document.createElement('textarea');
      area.value = text;
      area.className = 'copy-fallback';
      area.setAttribute('readonly', '');
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      area.remove();
      return ok;
    },
    async openExternal(url) {
      window.open(url, '_blank', 'noopener');
      return true;
    },
  };

  const api = window.emojiCraft ?? browserFallback;

  const state = {
    theme: 'light',
    category: 'all',
    query: '',
    showSkins: true,
    selectedId: null,
    recent: [],
  };

  let entryById = new Map();
  let categoryOrder = [];
  let baseCounts = new Map();
  let appVersion = '0.1.0';
  let toastTimer = 0;
  let renderFrame = 0;
  let rovingTile = null;

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------

  const readStorage = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  const writeStorage = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage is optional; the app still works without it.
    }
  };

  const normalizeText = (value) =>
    String(value)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[_:]/g, ' ')
      .replace(/[‐‑‒–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const titleCase = (value) =>
    String(value).replace(/\b\w/g, (character) => character.toUpperCase());

  const countCommas = (number) => number.toLocaleString('en-US');

  const platformLabel = (platform) => {
    if (platform === 'win32') return 'Windows';
    if (platform === 'darwin') return 'macOS';
    if (platform === 'linux') return 'Linux';
    return platform || 'Desktop';
  };

  const scheduleRender = () => {
    if (renderFrame) cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      render();
    });
  };

  // ---------------------------------------------------------------------
  // Indexing
  // ---------------------------------------------------------------------

  function buildIndexes() {
    for (const entry of DATA.emojis) {
      entryById.set(entry.id, entry);
      entry._search = normalizeText(
        [
          entry.label,
          ...(entry.tags ?? []),
          ...(entry.shortcodes ?? []),
          entry.hexcode,
          entry.codepoints,
          entry.categoryLabel,
          entry.subgroupLabel,
          entry.emoticon,
          entry.variant ? 'skin tone variant' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    }

    categoryOrder = [...DATA.meta.categories];
    baseCounts = new Map();
    for (const entry of DATA.emojis) {
      if (!entry.variant) baseCounts.set(entry.category, (baseCounts.get(entry.category) ?? 0) + 1);
    }
  }

  function getVisibleEntries() {
    const query = normalizeText(state.query);
    const tokens = query ? query.split(' ').filter(Boolean) : [];
    const results = [];

    for (const entry of DATA.emojis) {
      if (!state.showSkins && entry.variant) continue;
      if (state.category !== 'all' && entry.category !== state.category) continue;
      if (tokens.length && !tokens.every((token) => entry._search.includes(token))) continue;
      results.push(entry);
    }

    if (tokens.length) {
      results.sort((a, b) => relevance(a, query, tokens) - relevance(b, query, tokens) || a.order - b.order);
    }

    return results;
  }

  function relevance(entry, query, tokens) {
    if (entry._label === undefined) entry._label = normalizeText(entry.label);
    if (entry._label === query) return 0;
    if (entry._label.startsWith(query)) return 1;
    if (tokens.every((token) => entry._label.includes(token))) return 2;
    if (entry.shortcodes?.some((shortcode) => normalizeText(shortcode).startsWith(query))) return 3;
    return 4;
  }

  // ---------------------------------------------------------------------
  // Rendering: sidebar, grid, counts
  // ---------------------------------------------------------------------

  function renderCategories() {
    const fragment = document.createDocumentFragment();

    const allButton = document.createElement('button');
    allButton.type = 'button';
    allButton.className = 'category is-active';
    allButton.dataset.category = 'all';
    allButton.setAttribute('aria-pressed', 'true');

    const allIcon = document.createElement('span');
    allIcon.className = 'category__icon';
    allIcon.setAttribute('aria-hidden', 'true');
    allIcon.textContent = '✨';

    const allLabel = document.createElement('span');
    allLabel.className = 'category__label';
    allLabel.textContent = 'All emoji';

    const allCount = document.createElement('span');
    allCount.className = 'category__count numeric';
    allCount.dataset.countFor = 'all';

    allButton.append(allIcon, allLabel, allCount);
    fragment.appendChild(allButton);

    for (const category of categoryOrder) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'category';
      button.dataset.category = category.key;
      button.setAttribute('aria-pressed', 'false');

      const icon = document.createElement('span');
      icon.className = 'category__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = category.icon;

      const label = document.createElement('span');
      label.className = 'category__label';
      label.textContent = titleCase(category.label);

      const count = document.createElement('span');
      count.className = 'category__count numeric';
      count.dataset.countFor = category.key;

      button.append(icon, label, count);
      fragment.appendChild(button);
    }

    els.categoryList.replaceChildren(fragment);
  }

  function updateCategoryCounts() {
    const total = state.showSkins ? DATA.meta.totals.all : DATA.meta.totals.base;
    els.categoryTotal.textContent = countCommas(total);

    for (const element of $$('[data-count-for]')) {
      const key = element.dataset.countFor;
      const count =
        key === 'all'
          ? total
          : state.showSkins
            ? DATA.meta.categories.find((category) => category.key === key)?.count ?? 0
            : baseCounts.get(key) ?? 0;
      element.textContent = countCommas(count);
    }

    els.skinHint.textContent = state.showSkins
      ? `${countCommas(DATA.meta.totals.skins)} variants`
      : 'base set only';
  }

  function updateActiveCategory() {
    for (const button of $$('.category')) {
      const active = button.dataset.category === state.category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function createTile(entry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'emoji-tile';
    button.dataset.id = entry.id;
    button.tabIndex = -1;
    button.title = `${entry.label}${entry.shortcodes?.[0] ? ` · :${entry.shortcodes[0]}:` : ''}`;
    button.setAttribute(
      'aria-label',
      `${entry.label}. ${entry.variant ? 'Skin-tone variant. ' : ''}Click to copy, or shift-click to add to the copy bar.`,
    );

    const glyph = document.createElement('span');
    glyph.className = 'emoji-tile__glyph';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = entry.emoji;

    const name = document.createElement('span');
    name.className = 'emoji-tile__name';
    name.textContent = entry.label;

    button.append(glyph, name);
    return button;
  }

  function render({ resetScroll = true } = {}) {
    const entries = getVisibleEntries();
    const grouped = new Map();

    for (const entry of entries) {
      const group = grouped.get(entry.category);
      if (group) group.push(entry);
      else grouped.set(entry.category, [entry]);
    }

    const fragment = document.createDocumentFragment();
    for (const category of categoryOrder) {
      const items = grouped.get(category.key);
      if (!items?.length) continue;

      const section = document.createElement('section');
      section.className = 'emoji-group';
      section.dataset.category = category.key;

      const head = document.createElement('div');
      head.className = 'group-head';

      const headLabel = document.createElement('span');
      headLabel.textContent = titleCase(category.label);

      const headCount = document.createElement('span');
      headCount.className = 'group-head__count numeric';
      headCount.textContent = countCommas(items.length);

      head.append(headLabel, headCount);

      const grid = document.createElement('div');
      grid.className = 'emoji-grid';
      const tileFragment = document.createDocumentFragment();
      for (const entry of items) tileFragment.appendChild(createTile(entry));
      grid.appendChild(tileFragment);

      section.append(head, grid);
      fragment.appendChild(section);
    }

    els.emojiResults.replaceChildren(fragment);
    rovingTile = null;

    const hasResults = entries.length > 0;
    els.emojiResults.hidden = !hasResults;
    els.emptyState.hidden = hasResults;

    if (!hasResults) {
      const category = categoryOrder.find((item) => item.key === state.category);
      const where = state.category === 'all' ? 'in the library' : `in ${titleCase(category?.label ?? state.category)}`;
      els.emptyText.textContent = state.query.trim()
        ? `No emoji match “${state.query.trim()}” ${where}.`
        : `There are no emoji ${where}.`;
    }

    if (hasResults) {
      const selected =
        (state.selectedId && els.emojiResults.querySelector(`.emoji-tile[data-id="${state.selectedId}"]`)) ||
        els.emojiResults.querySelector('.emoji-tile');
      if (selected) {
        selected.tabIndex = 0;
        rovingTile = selected;
      }
    }

    updateResultCount(entries.length);
    if (resetScroll) els.emojiScroll.scrollTop = 0;
  }

  function updateResultCount(shown) {
    const category = categoryOrder.find((item) => item.key === state.category);
    const scope = state.showSkins
      ? state.category === 'all'
        ? DATA.meta.totals.all
        : category?.count ?? 0
      : state.category === 'all'
        ? DATA.meta.totals.base
        : baseCounts.get(state.category) ?? 0;

    const filtered = state.query.trim() !== '' || state.category !== 'all' || !state.showSkins;
    els.resultCount.textContent = filtered
      ? `${countCommas(shown)} of ${countCommas(scope)}`
      : `${countCommas(shown)} emoji`;
  }

  // ---------------------------------------------------------------------
  // Selection and details
  // ---------------------------------------------------------------------

  function selectEntry(id, { scroll = false, focus = false } = {}) {
    const entry = entryById.get(id);
    if (!entry) return;

    state.selectedId = id;

    for (const tile of $$('.emoji-tile.is-selected')) tile.classList.remove('is-selected');

    const tile = els.emojiResults.querySelector(`.emoji-tile[data-id="${id}"]`);
    if (tile) {
      tile.classList.add('is-selected');
      if (rovingTile && rovingTile !== tile) rovingTile.tabIndex = -1;
      tile.tabIndex = 0;
      rovingTile = tile;
      if (scroll) tile.scrollIntoView({ block: 'nearest' });
      if (focus) tile.focus({ preventScroll: true });
    }

    renderDetails(entry);
  }

  function renderDetails(entry) {
    els.detailEmoji.textContent = entry.emoji;
    els.detailLabel.textContent = entry.label;

    const subParts = [
      titleCase(entry.categoryLabel),
      entry.subgroupLabel ? titleCase(entry.subgroupLabel) : null,
      entry.version > 0 ? `Emoji ${entry.version.toFixed(1)}` : null,
    ].filter(Boolean);
    els.detailSub.textContent = subParts.join(' · ');

    els.detailStrip.textContent = entry.variant ? 'Skin variant' : 'Base emoji';
    els.detailCodepoints.textContent = entry.codepoints;
    els.detailHexcode.textContent = entry.hexcode;

    const shortcodes = entry.shortcodes ?? [];
    els.detailShortcode.textContent = shortcodes.length
      ? `:${shortcodes[0]}:${shortcodes.length > 1 ? ` +${shortcodes.length - 1}` : ''}`
      : '—';
    els.detailShortcode.title = shortcodes.map((shortcode) => `:${shortcode}:`).join('  ');

    els.detailVersion.textContent = entry.version > 0 ? entry.version.toFixed(1) : '—';
    els.detailToneRow.hidden = !entry.variant;
    els.detailTone.textContent = entry.variant
      ? (entry.toneNumbers ?? []).map((tone) => TONE_NAMES[tone]).filter(Boolean).join(' + ')
      : '—';

    const keywords = [...new Set(entry.tags ?? [])];
    const chipFragment = document.createDocumentFragment();
    for (const keyword of keywords) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = keyword;
      chipFragment.appendChild(chip);
    }
    if (!keywords.length) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = 'No keywords';
      chipFragment.appendChild(chip);
    }
    els.detailKeywords.replaceChildren(chipFragment);
    els.detailKeywordCount.textContent = keywords.length ? String(keywords.length) : '';

    els.detailCopy.disabled = false;
    els.detailAdd.disabled = false;
  }

  function renderRecent() {
    if (!state.recent.length) {
      els.recentGrid.replaceChildren(els.recentEmpty);
      els.recentEmpty.hidden = false;
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const id of state.recent) {
      const entry = entryById.get(id);
      if (!entry) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'recent-tile';
      button.dataset.id = id;
      button.title = `${entry.label} — copy again`;
      button.setAttribute('aria-label', `Copy ${entry.label} again`);
      button.textContent = entry.emoji;
      fragment.appendChild(button);
    }

    if (!fragment.childNodes.length) {
      els.recentGrid.replaceChildren(els.recentEmpty);
      els.recentEmpty.hidden = false;
      return;
    }

    els.recentGrid.replaceChildren(fragment);
  }

  function addRecent(id) {
    state.recent = [id, ...state.recent.filter((item) => item !== id)].slice(0, MAX_RECENT);
    writeStorage(RECENT_KEY, JSON.stringify(state.recent));
    renderRecent();
  }

  // ---------------------------------------------------------------------
  // Clipboard and copy bar
  // ---------------------------------------------------------------------

  async function copyText(text) {
    if (!text) return false;
    if (api?.copyText) {
      try {
        return await api.copyText(text);
      } catch {
        return false;
      }
    }
    return browserFallback.copyText(text);
  }

  async function copyEntry(entry) {
    const ok = await copyText(entry.emoji);
    if (!ok) {
      showToast('Copy failed', 'The clipboard did not accept the emoji.', '⚠');
      return;
    }

    selectEntry(entry.id);
    addRecent(entry.id);
    showToast('Copied', entry.label, entry.emoji);
  }

  function addToCopyBar(entry) {
    els.copybarInput.value += entry.emoji;
    syncCopybar();
    const count = Array.from(els.copybarInput.value).length;
    showToast('Added to copy bar', `${entry.label} · ${count} character${count === 1 ? '' : 's'}`, entry.emoji);
  }

  function syncCopybar() {
    const hasText = els.copybarInput.value.trim().length > 0;
    els.copybarCopy.disabled = !hasText;
    els.copybarClear.disabled = !hasText;
  }

  async function copyCopybar() {
    const text = els.copybarInput.value;
    if (!text.trim()) {
      showToast('Copy bar is empty', 'Shift-click emoji tiles to collect a string.', '');
      els.copybarInput.focus();
      return;
    }

    const ok = await copyText(text);
    if (!ok) {
      showToast('Copy failed', 'The clipboard did not accept the text.', '⚠');
      return;
    }

    const count = Array.from(text).length;
    showToast('Copied copy bar', `${count} character${count === 1 ? '' : 's'} to the clipboard.`, '✓');
  }

  function clearCopybar() {
    els.copybarInput.value = '';
    syncCopybar();
    els.copybarInput.focus();
  }

  // ---------------------------------------------------------------------
  // Toast, theme, footer and about
  // ---------------------------------------------------------------------

  function showToast(title, detail = '', glyph = '') {
    els.toastEmoji.textContent = glyph;
    els.toastTitle.textContent = title;
    els.toastDetail.textContent = detail;
    els.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2200);
  }

  function updateFooter() {
    const theme = state.theme === 'dark' ? 'Dark' : 'Light';
    els.deviceLine.textContent = `${theme} · Offline · v${appVersion}`;
    els.statusLine.textContent = `Ready · ${countCommas(DATA.meta.totals.all)} emoji · Emoji ${DATA.meta.emojiVersion}`;
  }

  function applyTheme(theme, { persist = true, syncMain = true } = {}) {
    const next = theme === 'dark' ? 'dark' : 'light';
    const root = document.documentElement;
    /* Suppress colour transitions for one frame so the palette swap is
       instant instead of easing through mismatched intermediate colours. */
    root.classList.add('theme-switching');
    state.theme = next;
    root.dataset.theme = next;

    for (const button of $$('[data-theme-choice]')) {
      const active = button.dataset.themeChoice === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    if (persist) writeStorage(THEME_KEY, next);
    if (syncMain) api?.setTheme?.(next);
    updateFooter();
    void root.offsetWidth;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => root.classList.remove('theme-switching'));
    });
  }

  function clearSearch({ focus = true } = {}) {
    state.query = '';
    els.search.value = '';
    els.searchClear.hidden = true;
    scheduleRender();
    if (focus) els.search.focus({ preventScroll: true });
  }

  function focusFirstTile() {
    els.emojiResults.querySelector('.emoji-tile')?.focus();
  }

  function handleGridKeydown(event) {
    const tile = event.target.closest('.emoji-tile');
    if (!tile) return;

    const tiles = [...els.emojiResults.querySelectorAll('.emoji-tile')];
    if (!tiles.length) return;

    const index = tiles.indexOf(tile);
    const grid = tile.closest('.emoji-grid');
    const columns = grid
      ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter((value) => value !== '').length
      : 1;
    let nextIndex = -1;

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = Math.min(index + 1, tiles.length - 1);
        break;
      case 'ArrowLeft':
        nextIndex = Math.max(index - 1, 0);
        break;
      case 'ArrowDown':
        nextIndex = Math.min(index + Math.max(columns, 1), tiles.length - 1);
        break;
      case 'ArrowUp':
        nextIndex = Math.max(index - Math.max(columns, 1), 0);
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = tiles.length - 1;
        break;
      default:
        return;
    }

    if (nextIndex === index || nextIndex < 0) return;
    event.preventDefault();
    tiles[nextIndex].focus();
  }

  function openAbout() {
    if (typeof els.aboutDialog.showModal === 'function') els.aboutDialog.showModal();
    else els.aboutDialog.setAttribute('open', '');
  }

  // ---------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------

  function wireEvents() {
    els.categoryList.addEventListener('click', (event) => {
      const button = event.target.closest('.category');
      if (!button) return;
      state.category = button.dataset.category;
      updateActiveCategory();
      render();
    });

    els.skinToggle.addEventListener('change', () => {
      state.showSkins = els.skinToggle.checked;
      writeStorage(SKINS_KEY, String(state.showSkins));
      updateCategoryCounts();
      render();
    });

    els.search.addEventListener('input', () => {
      state.query = els.search.value;
      els.searchClear.hidden = els.search.value.length === 0;
      scheduleRender();
    });

    els.search.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter') {
        event.preventDefault();
        focusFirstTile();
      }
    });

    els.searchClear.addEventListener('click', () => clearSearch());

    els.emojiResults.addEventListener('click', (event) => {
      const tile = event.target.closest('.emoji-tile');
      if (!tile) return;
      const entry = entryById.get(tile.dataset.id);
      if (!entry) return;

      if (event.shiftKey) {
        selectEntry(entry.id);
        addToCopyBar(entry);
      } else {
        copyEntry(entry);
      }
    });

    els.emojiResults.addEventListener('contextmenu', (event) => {
      const tile = event.target.closest('.emoji-tile');
      if (!tile) return;
      event.preventDefault();
      const entry = entryById.get(tile.dataset.id);
      if (!entry) return;
      selectEntry(entry.id);
      addToCopyBar(entry);
    });

    els.emojiResults.addEventListener('focusin', (event) => {
      const tile = event.target.closest('.emoji-tile');
      if (!tile) return;
      const entry = entryById.get(tile.dataset.id);
      if (!entry) return;
      if (rovingTile && rovingTile !== tile) rovingTile.tabIndex = -1;
      tile.tabIndex = 0;
      rovingTile = tile;
      selectEntry(entry.id);
    });

    els.emojiScroll.addEventListener('keydown', handleGridKeydown);

    els.copybarInput.addEventListener('input', syncCopybar);
    els.copybarInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        copyCopybar();
      }
    });
    els.copybarCopy.addEventListener('click', copyCopybar);
    els.copybarClear.addEventListener('click', clearCopybar);

    for (const link of $$('a[data-external]')) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        api.openExternal?.(link.href);
      });
    }

    els.detailCopy.addEventListener('click', () => {
      const entry = entryById.get(state.selectedId);
      if (entry) copyEntry(entry);
    });

    els.detailAdd.addEventListener('click', () => {
      const entry = entryById.get(state.selectedId);
      if (entry) addToCopyBar(entry);
    });

    els.recentGrid.addEventListener('click', (event) => {
      const button = event.target.closest('.recent-tile');
      if (!button) return;
      const entry = entryById.get(button.dataset.id);
      if (!entry) return;
      selectEntry(entry.id, { scroll: true });
      copyEntry(entry);
    });

    els.emptyClear.addEventListener('click', () => {
      state.category = 'all';
      updateActiveCategory();
      clearSearch();
      scheduleRender();
    });

    for (const button of $$('[data-theme-choice]')) {
      button.addEventListener('click', () => applyTheme(button.dataset.themeChoice));
    }

    els.aboutBtn.addEventListener('click', openAbout);
    els.aboutClose.addEventListener('click', () => els.aboutDialog.close());
    els.aboutOk.addEventListener('click', () => els.aboutDialog.close());
    els.aboutDialog.addEventListener('click', (event) => {
      if (event.target === els.aboutDialog) els.aboutDialog.close();
    });

    document.addEventListener('keydown', (event) => {
      if (els.aboutDialog.open) return;

      const command = event.ctrlKey || event.metaKey;
      if (command && (event.key.toLowerCase() === 'f' || event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        els.search.focus();
        els.search.select();
        return;
      }

      if (event.key === 'Escape' && (state.query || document.activeElement === els.search)) {
        if (state.query) {
          event.preventDefault();
          clearSearch();
        }
      }
    });
  }

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  function boot() {
    if (!DATA?.emojis?.length) {
      document.body.textContent = 'Emoji data failed to load. Please reinstall EmojiCraft.';
      return;
    }

    buildIndexes();
    renderCategories();

    const storedTheme = readStorage(THEME_KEY);
    applyTheme(storedTheme === 'dark' ? 'dark' : 'light', { persist: false });
    if (!storedTheme) {
      api?.getTheme?.().then((prefs) => {
        if (prefs?.theme === 'dark') applyTheme('dark', { persist: false });
      });
    }

    const storedSkins = readStorage(SKINS_KEY);
    state.showSkins = storedSkins !== 'false';
    els.skinToggle.checked = state.showSkins;

    try {
      const storedRecent = JSON.parse(readStorage(RECENT_KEY) || '[]');
      state.recent = Array.isArray(storedRecent) ? storedRecent.filter((id) => entryById.has(id)).slice(0, MAX_RECENT) : [];
    } catch {
      state.recent = [];
    }

    els.emojiVersionStrip.textContent = DATA.meta.emojiVersion;
    updateCategoryCounts();
    updateActiveCategory();
    renderRecent();
    syncCopybar();
    render();

    const first = getVisibleEntries()[0];
    if (first) selectEntry(first.id);

    els.aboutTotal.textContent = `${countCommas(DATA.meta.totals.all)} emoji · ${countCommas(DATA.meta.totals.base)} base + ${countCommas(DATA.meta.totals.skins)} skin tones`;
    els.aboutData.textContent = `Emoji ${DATA.meta.emojiVersion} · ${DATA.meta.source}`;
    els.aboutLicense.textContent = DATA.meta.license;

    api?.getAppInfo?.().then((info) => {
      if (!info) return;
      appVersion = info.version || appVersion;
      els.aboutVersion.textContent = `Version ${appVersion}`;
      els.aboutPlatform.textContent = `${platformLabel(info.platform)} · Electron ${info.electron ?? '—'}`;
      updateFooter();
    });

    wireEvents();
    els.search.focus({ preventScroll: true });
    window.__EMOJICRAFT_READY__ = true;
  }

  boot();
})();
