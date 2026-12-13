import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import en from './locales/en.json';
import hi from './locales/hi.json';
import te from './locales/te.json';

const appPath = fileURLToPath(new URL('../App.jsx', import.meta.url));
const adminPath = fileURLToPath(new URL('../pages/AdminDashboard.jsx', import.meta.url));
const formatPath = fileURLToPath(new URL('./format.js', import.meta.url));

describe('translation coverage', () => {
  it('keeps English, Telugu, and Hindi dictionaries in parity', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(te).sort()).toEqual(Object.keys(en).sort());
    for (const dictionary of [en, hi, te]) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value, `translation ${key}`).toBeTruthy();
      }
    }
  });

  it('defines each literal translation key used by application components', async () => {
    const source = `${await readFile(appPath, 'utf8')}\n${await readFile(adminPath, 'utf8')}`;
    const keys = [...source.matchAll(/\bt\(['"]([A-Za-z][A-Za-z0-9]*)['"]\)/g)].map(match => match[1]);
    expect(keys.length).toBeGreaterThan(100);
    for (const key of keys) expect(en, `English key ${key}`).toHaveProperty(key);
  });

  it('defines labels used by dynamic form and record data', () => {
    const required = ['nitrogen','phosphorus','potassium','temperature','humidity','rainfall','state','district','village','area','soilType','irrigation','season','previousCrop','name','email','password','expertSuggestion','cropName','scientificName','waterRequirements','durationDays','fieldRequired','invalidFieldValue','farmerRole','expertRole','adminRole','currencyPerQuintal','updatedAt','providerLive','providerCached','providerStale','cropRice','soilAlluvial','irrigationRainfed','seasonKharif'];
    for (const dictionary of [en,hi,te]) for (const key of required) expect(dictionary, `${key} for ${dictionary.langCode}`).toHaveProperty(key);
  });
});
