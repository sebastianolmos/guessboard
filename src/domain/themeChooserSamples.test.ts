import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveThemeSampleUrl } from '../browser/themeSampleUrls';
import {
  THEME_CHOOSER_SAMPLES,
  THEME_CHOOSER_SAMPLE_ORDER,
  getThemeChooserSampleFile,
} from './themeChooserSamples';
import { SHEET_THEME_CHOICES } from './sheetTheme';

const PUBLIC_DIR = resolve(process.cwd(), 'public');

function readSample(id: keyof typeof THEME_CHOOSER_SAMPLES): string {
  return readFileSync(
    resolve(PUBLIC_DIR, getThemeChooserSampleFile(id)),
    'utf8',
  );
}

describe('theme chooser samples', () => {
  it('lists the six approved choices in picker order with notes for Clásico and Sin tema', () => {
    expect(THEME_CHOOSER_SAMPLE_ORDER).toEqual(
      SHEET_THEME_CHOICES.map((choice) => choice.id),
    );
    expect(
      THEME_CHOOSER_SAMPLE_ORDER.map((id) => THEME_CHOOSER_SAMPLES[id].name),
    ).toEqual([
      'Misterio',
      'Exploradores',
      'Stickers',
      'Galaxia',
      'Clásico',
      'Sin tema',
    ]);
    expect(THEME_CHOOSER_SAMPLES.classic.note).toBe('Menos tinta');
    expect(THEME_CHOOSER_SAMPLES.none.note).toBe('Diseño original');
    expect(
      THEME_CHOOSER_SAMPLE_ORDER.filter(
        (id) => THEME_CHOOSER_SAMPLES[id].note !== null,
      ),
    ).toEqual(['classic', 'none']);
  });

  it('ships six local lightweight SVGs with the same original portrait and no external assets', () => {
    const portraits = new Set<string>();

    for (const id of THEME_CHOOSER_SAMPLE_ORDER) {
      const sample = THEME_CHOOSER_SAMPLES[id];
      const filePath = resolve(PUBLIC_DIR, getThemeChooserSampleFile(id));
      const size = statSync(filePath).size;
      const svg = readSample(id);

      expect(size).toBeGreaterThan(1_000);
      expect(size).toBeLessThan(25_000);
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain(
        `aria-label="Muestra del tema ${sample.name} con Luna"`,
      );
      expect(svg).not.toContain('<script');
      expect(svg).not.toContain('@font-face');
      expect(svg).not.toContain('<image');
      expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(
        /https?:\/\//,
      );
      expect(svg).not.toMatch(/url\((?!#)/);

      if (id !== 'none') {
        expect(svg).not.toContain('<text');
      }

      const portrait = svg.match(/<g id="luna-portrait"[\s\S]*?<\/g>/)?.[0];
      expect(portrait).toBeDefined();
      portraits.add(portrait!);
    }

    expect(portraits).toHaveLength(1);
  });

  it('resolves local base-relative sample URLs', () => {
    for (const id of THEME_CHOOSER_SAMPLE_ORDER) {
      expect(getThemeChooserSampleFile(id)).toBe(
        `theme-samples/${THEME_CHOOSER_SAMPLES[id].file}`,
      );
      expect(resolveThemeSampleUrl(id)).toBe(
        `/theme-samples/${THEME_CHOOSER_SAMPLES[id].file}`,
      );
    }
  });
});
