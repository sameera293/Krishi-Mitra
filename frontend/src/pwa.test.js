import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import guideEnglish from './i18n/guideEnglish.json';

const serviceWorkerPath = fileURLToPath(new URL('../public/sw.js', import.meta.url));
const manifestPath = fileURLToPath(new URL('../public/manifest.webmanifest', import.meta.url));
const offlinePagePath = fileURLToPath(new URL('../public/offline.html', import.meta.url));

function loadWorker({ fetchImpl = async () => ({ ok: true, clone() { return this; } }) } = {}) {
  const listeners = {};
  const deleted = [];
  const put = [];
  const cache = { addAll: async () => {}, put: async (...args) => put.push(args), match: async path => ({ cached: path }) };
  const caches = {
    open: async () => cache,
    match: async path => ({ cached: path }),
    keys: async () => ['krishi-static-v2', 'krishi-static-v3', 'unrelated-cache'],
    delete: async key => { deleted.push(key); return true; },
  };
  const self = { location: { origin: 'https://krishi.test' }, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (name, callback) => { listeners[name] = callback; } };
  runInNewContext(readFileSync(serviceWorkerPath), { self, caches, URL, Promise, fetch: fetchImpl });
  return { listeners, deleted, put, cache };
}

import { readFileSync } from 'node:fs';

describe('PWA shell configuration', () => {
  it('declares standalone mode, theme colors, and install-size icons', async () => {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    expect(manifest.display).toBe('standalone');
    expect(manifest.scope).toBe('/');
    expect(manifest.theme_color).toBe('#14532d');
    expect(manifest.icons.some(icon => icon.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some(icon => icon.sizes === '512x512')).toBe(true);
    expect(manifest.icons.every(icon => icon.type !== 'image/svg+xml')).toBe(true);
  });

  it('deletes older application shell caches during activation', async () => {
    const { listeners, deleted } = loadWorker();
    let wait;
    listeners.activate({ waitUntil: promise => { wait = promise; } });
    await wait;
    expect(deleted).toEqual(['krishi-static-v2']);
  });

  it('pre-caches the offline page and install icons during worker installation', async () => {
    const { listeners, cache } = loadWorker();
    let precached;
    let waiting;
    cache.addAll = async paths => { precached = paths; };
    listeners.install({ waitUntil: promise => { waiting = promise; } });
    await waiting;
    expect(precached).toContain('/offline.html');
    expect(precached).toContain('/');
    expect(precached).toContain('/icons/icon-192.png');
    expect(precached).toContain('/icons/icon-512.png');
  });

  it('leaves same-origin API and cross-origin requests out of Cache Storage', () => {
    const { listeners } = loadWorker();
    for (const url of ['https://krishi.test/api/farmers/profile', 'https://api.example.test/weather']) {
      let handled = false;
      listeners.fetch({ request: { method: 'GET', url, mode: 'cors' }, respondWith: () => { handled = true; } });
      expect(handled).toBe(false);
    }
  });

  it('serves the cached application shell on a failed SPA navigation', async () => {
    const { listeners } = loadWorker({ fetchImpl: async () => { throw new Error('offline'); } });
    let response;
    listeners.fetch({ request: { method: 'GET', url: 'https://krishi.test/app', mode: 'navigate' }, respondWith: promise => { response = promise; } });
    await expect(response).resolves.toEqual({ cached: '/' });
  });

  it('opens the offline guide reader for guide navigations after network failure', async () => {
    const { listeners } = loadWorker({ fetchImpl: async () => { throw new Error('offline'); } });
    let response;
    listeners.fetch({ request: { method: 'GET', url: 'https://krishi.test/guides/guide-1', mode: 'navigate' }, respondWith: promise => { response = promise; } });
    await expect(response).resolves.toEqual({ cached: '/offline.html' });
  });

  it('offline guide reader only loads the current expanded guide cache version', async () => {
    const page = await readFile(offlinePagePath, 'utf8');
    expect(page).toContain('guides-expanded-v2-${language}');
    expect(page).toContain("row.contentVersion==='expanded-v2'&&row.displayContent");
    expect(page).toContain('renderArticle(row.displayContent||\'\',content)');
    expect(page).not.toContain('get(`guides-${language}`)');
  });

  it('renders multiple expanded guides from the versioned offline store', async () => {
    const page = await readFile(offlinePagePath, 'utf8');
    const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    const rows = ['Soil', 'Water'].map((slug, index) => ({
      id: `guide-${index}`, title: guideEnglish[slug].title, displayTitle: guideEnglish[slug].title,
      displayContent: guideEnglish[slug].content, contentVersion: 'expanded-v2', language: 'en', category: slug.toLowerCase(),
    }));
    const elements = new Map();
    const makeElement = tag => ({ tag, textContent: '', children: [], append(...nodes) { this.children.push(...nodes); } });
    const document = {
      documentElement: { lang: '' },
      getElementById(id) { if (!elements.has(id)) elements.set(id, makeElement('container')); return elements.get(id); },
      createElement: makeElement,
      createTextNode(textContent) { return { textContent }; },
    };
    const database = {
      objectStoreNames: { contains: name => name === 'guides' },
      transaction() { return { objectStore() { return { get(key) { expect(key).toBe('guides-expanded-v2-en'); const request = {}; queueMicrotask(() => { request.result = { value: rows }; request.onsuccess?.(); }); return request; } }; } }; },
      close() {},
    };
    const indexedDB = { open() { const request = { result: database }; queueMicrotask(() => request.onsuccess?.()); return request; } };
    runInNewContext(script, { document, indexedDB, localStorage: { getItem: () => 'en' }, location: { pathname: '/offline.html' }, queueMicrotask });
    await new Promise(resolve => setTimeout(resolve, 0));
    const articleNodes = elements.get('guides').children;
    expect(articleNodes).toHaveLength(2);
    expect(articleNodes.map(article => article.children[0].textContent)).toEqual([guideEnglish.Soil.title, guideEnglish.Water.title]);
    expect(articleNodes[0].children[2].children.some(node => node.tag === 'h3')).toBe(true);
    expect(articleNodes[0].children[2].children.some(node => node.tag === 'ol')).toBe(true);
    expect(elements.get('guide-status').textContent).toMatch(/Previously loaded guide/);
  });
});
