import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GUIDE_CONTENT_VERSION, GUIDE_TRANSLATIONS, parseGuideContent } from './guides';
import { localizedGuide } from './format';

const migrationPath = fileURLToPath(new URL('../../../backend/migrations/002_expand_knowledge_guides.sql', import.meta.url));
const slugs = ['Soil', 'Water', 'Pest'];
const requiredSections = ['परिचय', 'यह क्यों ज़रूरी है', 'काम के कदम', 'उदाहरण', 'आम गलतियाँ', 'सावधानियाँ', 'याद रखने योग्य बातें'];

describe('expanded Knowledge Center guides', () => {
  it('contains the three built-in English articles with all requested sections and substantial content', async () => {
    const sql = await readFile(migrationPath, 'utf8');
    const articles = [...sql.matchAll(/SET content = \$\$([\s\S]*?)\$\$\s*WHERE language='en'/g)].map(match => match[1]);
    expect(articles).toHaveLength(3);
    for (const content of articles) {
      const words = content.trim().split(/\s+/).length;
      expect(words).toBeGreaterThanOrEqual(500);
      expect(words).toBeLessThanOrEqual(800);
      for (const heading of ['Introduction', 'Why it is important', 'Practical steps', 'Example', 'Common mistakes', 'Precautions', 'Key takeaways', 'References']) {
        expect(content).toContain(`## ${heading}`);
      }
      expect(content).toMatch(/https:\/\//);
    }
  });

  it('provides full Telugu and Hindi versions for every seeded guide', () => {
    expect(Object.keys(GUIDE_TRANSLATIONS)).toEqual(expect.arrayContaining(['en', 'hi', 'te']));
    for (const slug of slugs) {
      expect(GUIDE_TRANSLATIONS.en[slug].content.split(/\s+/).length).toBeGreaterThanOrEqual(500);
    }
    for (const language of ['hi', 'te']) {
      for (const slug of slugs) {
        const guide = GUIDE_TRANSLATIONS[language][slug];
        expect(guide.title.length).toBeGreaterThan(5);
        expect(guide.content.split(/\s+/).length).toBeGreaterThan(300);
        expect(guide.content).toMatch(/https:\/\//);
      }
    }
  });

  it('renders all locale versions through the existing guide localization helper', () => {
    const guide = { id: 'soil-1', title: 'Start with a soil test', content: 'old short copy', language: 'en' };
    const english = localizedGuide(guide, key => key, 'en');
    const hindi = localizedGuide(guide, key => key, 'hi');
    const telugu = localizedGuide(guide, key => key, 'te');
    expect(english.displayContent).toBe(GUIDE_TRANSLATIONS.en.Soil.content);
    expect(hindi.displayTitle).toBe(GUIDE_TRANSLATIONS.hi.Soil.title);
    expect(telugu.displayContent).toBe(GUIDE_TRANSLATIONS.te.Soil.content);
    expect(hindi.displayContent).not.toBe(english.displayContent);
  });

  it('parses article headings, numbered actions, bullets and references into readable blocks', () => {
    const blocks = parseGuideContent('## Steps\n1. First **action**\n2. Second\n\n## Sources\n- [Official](https://example.gov.in)');
    expect(blocks.map(block => block.type)).toEqual(['heading', 'ordered', 'heading', 'unordered']);
    expect(blocks[1].items).toEqual(['First action', 'Second']);
    expect(GUIDE_CONTENT_VERSION).toBe('expanded-v2');
  });
});
