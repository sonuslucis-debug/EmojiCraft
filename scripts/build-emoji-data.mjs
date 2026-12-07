/**
 * Builds the offline emoji dataset used by the renderer.
 *
 * Source: emojibase-data 18.0.0 (MIT), whose annotations are derived from
 * Unicode CLDR. The full RGI set is flattened so that skin-tone variants are
 * first-class, searchable entries. Output is a plain JS file so the renderer
 * can load it from file:// without fetch/CORS issues.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const data = read('node_modules/emojibase-data/en/data.json');
const messages = read('node_modules/emojibase-data/en/messages.json');
const shortcodes = read('node_modules/emojibase-data/en/shortcodes/emojibase.json');
const pkg = read('node_modules/emojibase-data/package.json');

const groupByOrder = new Map(messages.groups.map((g) => [g.order, g]));
const subgroupByOrder = new Map(messages.subgroups.map((s) => [s.order, s]));
const toneByNumber = new Map([
  [1, 'light skin tone'],
  [2, 'medium-light skin tone'],
  [3, 'medium skin tone'],
  [4, 'medium-dark skin tone'],
  [5, 'dark skin tone'],
]);

const CATEGORY_ICONS = {
  'smileys-emotion': '😀',
  'people-body': '👋',
  component: '🧩',
  'animals-nature': '🐻',
  'food-drink': '🍔',
  activities: '⚽',
  'travel-places': '✈️',
  objects: '💡',
  symbols: '❤️',
  flags: '🏳️',
};

const SIDEBAR_ORDER = [
  'smileys-emotion',
  'people-body',
  'animals-nature',
  'food-drink',
  'activities',
  'travel-places',
  'objects',
  'symbols',
  'flags',
  'component',
];

const codepoints = (hexcode) =>
  hexcode
    .split('-')
    .map((part) => `U+${part.toUpperCase().padStart(4, '0')}`)
    .join(' ');

const getShortcodes = (hexcode, fallbackHexcodes = []) => {
  const candidates = [hexcode, hexcode.replace(/-FE0F/g, ''), ...fallbackHexcodes];
  for (const candidate of candidates) {
    const found = shortcodes[candidate];
    if (found?.length) return [...new Set(found)];
  }
  return [];
};

const entries = [];

for (const base of data) {
  const group = base.group === undefined ? groupByOrder.get(2) : groupByOrder.get(base.group);
  const subgroup = base.subgroup === undefined ? null : subgroupByOrder.get(base.subgroup);
  const categoryKey = group?.key ?? 'component';
  const baseOrder = base.order ?? 9000 + (parseInt(base.hexcode.slice(0, 4), 16) % 1000);

  entries.push({
    id: base.hexcode.toLowerCase(),
    emoji: base.emoji,
    label: base.label,
    category: categoryKey,
    categoryLabel: group?.message ?? 'components',
    subgroup: subgroup?.key ?? null,
    subgroupLabel: subgroup?.message ?? null,
    order: baseOrder,
    version: base.version ?? 0,
    tone: 0,
    toneNumbers: [],
    variant: false,
    base: null,
    shortcodes: getShortcodes(base.hexcode),
    tags: [...new Set(base.tags ?? [])],
    hexcode: base.hexcode,
    codepoints: codepoints(base.hexcode),
    emoticon: base.emoticon ?? null,
    type: base.type ?? 1,
  });

  for (const skin of base.skins ?? []) {
    const toneLabel = toneByNumber.get(Number(skin.tone)) ?? '';
    const labelTone = skin.label.includes(':') ? skin.label.split(':').slice(1).join(':').trim() : toneLabel;
    const variantWords = `${labelTone} ${toneLabel}`.split(/\s+|,\s*/).filter(Boolean);
    const tags = [...new Set([...(base.tags ?? []), ...variantWords, 'skin', 'tone'])];
    entries.push({
      id: skin.hexcode.toLowerCase(),
      emoji: skin.emoji,
      label: skin.label,
      category: categoryKey,
      categoryLabel: group?.message ?? 'components',
      subgroup: subgroup?.key ?? null,
      subgroupLabel: subgroup?.message ?? null,
      order: skin.order ?? baseOrder + Number(skin.tone) / 10,
      version: skin.version ?? base.version ?? 0,
      tone: skin.tone ?? 0,
      toneNumbers: String(skin.tone ?? '')
        .split(',')
        .map(Number)
        .filter(Boolean),
      variant: true,
      base: base.hexcode.toLowerCase(),
      shortcodes: getShortcodes(skin.hexcode, [base.hexcode]),
      tags,
      hexcode: skin.hexcode,
      codepoints: codepoints(skin.hexcode),
      emoticon: null,
      type: skin.type ?? 1,
    });
  }
}

// Guard against any duplicate hexcodes in the source.
const unique = [...new Map(entries.map((entry) => [entry.id, entry])).values()];
unique.sort((a, b) => a.order - b.order || a.hexcode.localeCompare(b.hexcode));

const categoryMap = new Map();
for (const entry of unique) {
  const existing = categoryMap.get(entry.category);
  if (existing) {
    existing.count += 1;
  } else {
    categoryMap.set(entry.category, {
      key: entry.category,
      label: entry.categoryLabel,
      count: 1,
      icon: CATEGORY_ICONS[entry.category] ?? '•',
      sidebarOrder: SIDEBAR_ORDER.indexOf(entry.category),
      order: messages.groups.find((g) => g.key === entry.category)?.order ?? 99,
    });
  }
}

const categories = [...categoryMap.values()].sort((a, b) => a.sidebarOrder - b.sidebarOrder);
const maxVersion = Math.max(...unique.map((entry) => Number(entry.version) || 0));
const total = unique.length;
const baseCount = unique.filter((entry) => !entry.variant).length;
const skinCount = total - baseCount;

const meta = {
  totals: { all: total, base: baseCount, skins: skinCount },
  categories,
  emojiVersion: maxVersion ? maxVersion.toFixed(1) : '17.0',
  source: `emojibase-data ${pkg.version}`,
  license: 'Emoji annotations from Emojibase (MIT) / Unicode CLDR. Artwork: Noto Color Emoji (SIL OFL 1.1). Interface: Montserrat (SIL OFL 1.1).',
  skinTones: messages.skinTones,
  generatedAt: new Date().toISOString(),
};

const outDir = path.join(root, 'src', 'renderer', 'data');
fs.mkdirSync(outDir, { recursive: true });
const payload = `/* Generated by scripts/build-emoji-data.mjs — do not edit by hand. */\nwindow.EMOJICRAFT_DATA = ${JSON.stringify({ meta, emojis: unique }, null, 0)};\n`;
fs.writeFileSync(path.join(outDir, 'emojis.js'), payload, 'utf8');

console.log(
  `Wrote ${total.toLocaleString()} emoji (${baseCount.toLocaleString()} base + ${skinCount.toLocaleString()} skin tones) ` +
    `across ${categories.length} categories to src/renderer/data/emojis.js (${(payload.length / 1024 / 1024).toFixed(2)} MB).`,
);
