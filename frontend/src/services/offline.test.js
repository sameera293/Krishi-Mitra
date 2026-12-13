import { describe, expect, it } from 'vitest';
import { guideCacheKey } from './offline';

describe('guide cache versioning', () => {
  it('uses a content-versioned key so short pre-update guides cannot be read as current', () => {
    expect(guideCacheKey('en')).toBe('guides-expanded-v2-en');
    expect(guideCacheKey('hi')).not.toBe('guides-en');
    expect(guideCacheKey('te')).not.toBe(guideCacheKey('hi'));
  });
});

describe('private offline data cleanup', () => {
  it('removes the recommendation form and clears only personal IndexedDB stores', async () => {
    const removed = [];
    const cleared = [];
    globalThis.sessionStorage = { removeItem: key => removed.push(key) };
    globalThis.indexedDB = {
      open: () => {
        const tx = {
          objectStore: name => ({ clear: () => cleared.push(name) }),
          set oncomplete(callback) { queueMicrotask(callback); },
          set onerror(_) {},
        };
        const db = { transaction: names => { expect(names).toEqual(['recommendations', 'weather']); return tx; }, close() {} };
        const request = { result: db };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    };
    const { clearPrivate } = await import('./offline.js?privacy-cleanup-test');
    await clearPrivate();
    expect(removed).toEqual(['recommendation-form']);
    expect(cleared).toEqual(['recommendations', 'weather']);
    delete globalThis.sessionStorage;
    delete globalThis.indexedDB;
  });
});
