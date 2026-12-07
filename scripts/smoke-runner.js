'use strict';

/**
 * Development-only smoke test for the real Electron window.
 * Run with: set EMOJICRAFT_SMOKE=1 && npm start
 * It is required by src/main/main.js only when EMOJICRAFT_SMOKE is set.
 */
const { clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const artifactsDir = path.resolve(__dirname, '..', 'artifacts');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exec(window, code) {
  return window.webContents.executeJavaScript(code, true);
}

async function readClipboardText() {
  const value = await clipboard.readText();
  return typeof value === 'string' ? value : String(value ?? '');
}

async function waitForReady(window) {
  const ready = await exec(
    window,
    `new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (window.__EMOJICRAFT_READY__) {
          clearInterval(timer);
          resolve(true);
        } else if (Date.now() - started > 12000) {
          clearInterval(timer);
          resolve(false);
        }
      }, 50);
    })`,
  );
  if (!ready) throw new Error('Renderer never signalled readiness.');
}

async function capture(window, filename) {
  const image = await window.webContents.capturePage();
  const png = image.toPNG();
  if (!png.length) throw new Error(`Empty screenshot for ${filename}`);
  fs.writeFileSync(path.join(artifactsDir, filename), png);
  return path.join(artifactsDir, filename);
}

async function runSmoke(window) {
  fs.mkdirSync(artifactsDir, { recursive: true });
  const consoleErrors = [];
  window.webContents.on('console-message', (event) => {
    if (event.level === 'warning' || event.level === 'error') {
      consoleErrors.push({
        level: event.level,
        message: event.message,
        line: event.lineNumber,
        sourceId: event.sourceId,
      });
    }
  });

  window.setContentSize(1340, 860);
  /* Start from a known state so persisted theme, skin-tone, and recent choices
     from an earlier session cannot skew the results or screenshots. */
  await exec(
    window,
    `(() => {
      localStorage.removeItem('emojicraft.theme');
      localStorage.removeItem('emojicraft.skins');
      localStorage.removeItem('emojicraft.recent');
      return window.emojiCraft?.setTheme?.('light') ?? true;
    })()`,
  );
  window.webContents.reload();
  await delay(300);
  await waitForReady(window);
  await delay(500);

  const report = { startedAt: new Date().toISOString(), checks: {}, screenshots: {}, consoleErrors };

  report.checks.initial = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      groups: document.querySelectorAll('.emoji-group').length,
      categories: document.querySelectorAll('.category').length,
      activeCategory: document.querySelector('.category.is-active')?.dataset.category,
      result: document.querySelector('#result-count')?.textContent,
      selected: document.querySelector('.emoji-tile.is-selected')?.dataset.id,
      detailLabel: document.querySelector('#detail-label')?.textContent,
      theme: document.documentElement.dataset.theme,
      fonts: document.fonts.status
    }))()`,
  );

  await exec(
    window,
    `(() => {
      const input = document.querySelector('#search');
      input.value = 'thumbs';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`,
  );
  await delay(300);

  report.checks.search = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      hasThumbsUp: Boolean(document.querySelector('.emoji-tile[data-id="1f44d"]')),
      result: document.querySelector('#result-count')?.textContent,
      clearVisible: !document.querySelector('#search-clear')?.hidden
    }))()`,
  );

  await exec(window, `document.querySelector('.emoji-tile[data-id="1f44d"]')?.click(); true`);
  await delay(250);
  report.checks.instantCopy = { clipboard: await readClipboardText() };

  await exec(
    window,
    `document.querySelector('.emoji-tile[data-id="1f44d"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); true`,
  );
  await delay(150);
  report.checks.copyBar = await exec(
    window,
    `(() => ({
      value: document.querySelector('#copybar-input')?.value,
      copyEnabled: !document.querySelector('#copybar-copy')?.disabled
    }))()`,
  );

  await exec(window, `document.querySelector('#copybar-copy')?.click(); true`);
  await delay(200);
  report.checks.copyBarClipboard = await readClipboardText();

  await exec(window, `document.querySelector('#search-clear')?.click(); true`);
  await delay(300);
  report.checks.clearedSearch = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      query: document.querySelector('#search')?.value,
      clearHidden: document.querySelector('#search-clear')?.hidden,
      result: document.querySelector('#result-count')?.textContent
    }))()`,
  );

  /* Emoji 18 additions were absent from Segoe UI Emoji; render one through the
     bundled Noto font and keep a screenshot for visual verification. */
  await exec(
    window,
    `(() => {
      const input = document.querySelector('#search');
      input.value = 'cracking face';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`,
  );
  await delay(350);
  await exec(window, `document.querySelector('.emoji-tile')?.click(); true`);
  await delay(250);
  report.checks.newEmoji = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      label: document.querySelector('#detail-label')?.textContent,
      glyph: document.querySelector('#detail-emoji')?.textContent,
      fonts: document.fonts.check('30px "EmojiCraft Emoji"', '\\u{1FAEB}')
    }))()`,
  );
  report.screenshots.newEmoji = await capture(window, 'emojicraft-newemoji.png');
  await exec(window, `document.querySelector('#search-clear')?.click(); true`);
  await delay(300);

  await exec(window, `document.querySelector('.category[data-category="food-drink"]')?.click(); true`);
  await delay(250);
  report.checks.categoryFilter = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      active: document.querySelector('.category.is-active')?.dataset.category,
      group: document.querySelector('.group-head span')?.textContent
    }))()`,
  );

  await exec(window, `document.querySelector('.category[data-category="all"]')?.click(); true`);
  await delay(250);

  await exec(window, `document.querySelector('#skin-toggle').click(); true`);
  await delay(250);
  report.checks.withoutSkins = await exec(
    window,
    `(() => ({
      tiles: document.querySelectorAll('.emoji-tile').length,
      hint: document.querySelector('#skin-hint')?.textContent,
      result: document.querySelector('#result-count')?.textContent
    }))()`,
  );
  await exec(window, `document.querySelector('#skin-toggle').click(); true`);
  await delay(250);

  await exec(window, `document.querySelector('.emoji-tile[data-id="1f600"]')?.click(); true`);
  await delay(250);
  await exec(window, `document.querySelector('#toast')?.classList.remove('is-visible'); true`);

  await exec(window, `document.querySelector('[data-theme-choice="light"]')?.click(); true`);
  await delay(350);
  report.checks.lightTheme = await exec(
    window,
    `(() => ({
      theme: document.documentElement.dataset.theme,
      active: document.querySelector('[data-theme-choice].is-active')?.dataset.themeChoice,
      footer: document.querySelector('#device-line')?.textContent,
      selected: document.querySelector('#detail-label')?.textContent
    }))()`,
  );
  report.screenshots.light = await capture(window, 'emojicraft-light.png');

  await exec(window, `document.querySelector('#about-btn')?.click(); true`);
  await delay(200);
  report.checks.about = await exec(
    window,
    `(() => {
      const link = document.querySelector('.about-link');
      const credits = [...document.querySelectorAll('.credit-list li')].map((row) => row.textContent.replace(/\\s+/g, ' ').trim());
      return {
        open: document.querySelector('#about-dialog')?.open,
        designHref: link?.href,
        designText: link?.textContent?.trim(),
        credits
      };
    })()`,
  );
  report.screenshots.about = await capture(window, 'emojicraft-about.png');
  await exec(window, `document.querySelector('#about-ok')?.click(); true`);
  await delay(150);

  await exec(window, `document.querySelector('[data-theme-choice="dark"]')?.click(); true`);
  await delay(350);
  report.checks.darkTheme = await exec(
    window,
    `(() => {
      const styles = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return {
          color: cs.color,
          background: cs.backgroundColor,
          opacity: cs.opacity,
          disabled: 'disabled' in el ? el.disabled : undefined
        };
      };
      return {
        theme: document.documentElement.dataset.theme,
        active: document.querySelector('[data-theme-choice].is-active')?.dataset.themeChoice,
        footer: document.querySelector('#device-line')?.textContent,
        styles: {
          category: styles('.category:not(.is-active) .category__label'),
          categoryCount: styles('.category:not(.is-active) .category__count'),
          copybarLabel: styles('.copybar__label'),
          copyButton: styles('#copybar-copy'),
          addButton: styles('#detail-add'),
          detailTitle: styles('#detail-label'),
          resultCount: styles('#result-count')
        }
      };
    })()`,
  );
  report.screenshots.dark = await capture(window, 'emojicraft-dark.png');

  await exec(window, `document.querySelector('[data-theme-choice="light"]')?.click(); true`);
  await delay(200);

  await exec(window, `document.querySelector('#copybar-clear')?.click(); true`);
  await delay(150);
  report.checks.copyBarClear = await exec(
    window,
    `(() => ({
      value: document.querySelector('#copybar-input')?.value,
      clearDisabled: document.querySelector('#copybar-clear')?.disabled,
      copyDisabled: document.querySelector('#copybar-copy')?.disabled
    }))()`,
  );

  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(artifactsDir, 'smoke-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('[smoke] report:', JSON.stringify(report, null, 2));
}

module.exports = { runSmoke };
