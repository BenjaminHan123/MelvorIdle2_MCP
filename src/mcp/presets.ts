import { z } from 'zod';
import { calculatorPaths, parseWebsiteJson, readOptionalGuideJson, readWebsitePage, websiteUrl } from './website.ts';

const quantity = z.number().int().positive();
const positive = z.number().positive();
const amount = z.number().nonnegative();
const percent = z.number().min(0).max(100);
const name = z.string().min(1);
const item = z.object({ item: name, count: quantity });

const xpConfig = z.object({
  xp: z.array(amount).nonempty(),
  presets: z.array(z.object({
    id: name, name, skill: name, level: quantity, xp: positive, seconds: positive,
    product: item, productName: name,
    materials: z.array(item.extend({ name, href: name, recipe: name.optional() })),
  })),
}).refine(({ xp, presets }) => presets.every(preset => preset.level <= xp.length), 'Preset levels exceed the published XP table.');

const dropConfig = z.array(z.object({
  key: name, enemy: name, item: name, enemyHref: name, itemHref: name, version: name,
  min: amount, max: amount, chance: z.number().min(0).max(1), average: amount,
  price: amount, directGp: amount, otherLootGp: amount,
}));

const incomeConfig = z.array(z.object({
  id: name, name, basis: name, unit: name, description: name,
  config: z.object({
    activeSeconds: positive, gatheringSeconds: amount.nullable(), units: amount, unitGp: amount,
    directGp: amount.nullable(), otherGp: amount.nullable(), costsGp: amount.nullable(), stockValue: amount,
  }),
}));

type Page = Awaited<ReturnType<typeof readWebsitePage>>;
const configs = {
  xp: { schema: xpConfig, read: (page: Page) => page('script#xp-config').text() },
  drop: { schema: dropConfig, read: (page: Page) => page('#drop-config').attr('data-config') },
  gp: { schema: incomeConfig, read: (page: Page) => page('#income-config').attr('data-routes') },
};

export function parseCalculatorPage<K extends keyof typeof configs>(key: K, page: Page) {
  return parseWebsiteJson(configs[key].read(page) ?? '', websiteUrl(calculatorPaths[key]).href);
}

async function readCalculator<K extends keyof typeof configs>(key: K): Promise<z.output<(typeof configs)[K]['schema']>> {
  const apiPath = `/api/guide/v1/calculators/${key}.json`;
  const live = await readOptionalGuideJson(apiPath);
  const data = configs[key].schema.safeParse(live ?? parseCalculatorPage(key, await readWebsitePage(calculatorPaths[key])));
  const url = websiteUrl(live === null ? calculatorPaths[key] : apiPath).href;
  if (!data.success) throw new Error(`The published calculator data at ${url} has an unexpected format.`);
  return data.data as z.output<(typeof configs)[K]['schema']>;
}

export const readXp = () => readCalculator('xp');
export const readDrops = () => readCalculator('drop');
export const readIncome = () => readCalculator('gp');

export function parseIdleThreshold(page: Page) {
  const value = page('#idle-combat-form input[name="threshold"]').attr('value');
  return value?.trim() ? Number(value) : undefined;
}

export async function readIdleThreshold() {
  const live = await readOptionalGuideJson('/api/guide/v1/calculators/idle.json');
  const threshold = percent.safeParse(live === null ? parseIdleThreshold(await readWebsitePage(calculatorPaths.idle))
    : z.object({ thresholdPercent: percent }).parse(live).thresholdPercent);
  if (!threshold.success) throw new Error(`The Auto Eat default is unavailable at ${websiteUrl(calculatorPaths.idle).href}.`);
  return threshold.data;
}
