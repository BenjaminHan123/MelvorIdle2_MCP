import { z } from 'zod';
import { chineseHref, copyFor, type GuideLanguage } from '../lib/locale.ts';

export const languageInput = z.enum(['en', 'zh-Hans']).optional()
  .describe('Response language. Use zh-Hans for Simplified Chinese. 请用 zh-Hans 请求简体中文。');

export function responseLanguage(language: GuideLanguage | undefined, text: string): GuideLanguage {
  return language ?? (/\p{Script=Han}/u.test(text) ? 'zh-Hans' : 'en');
}

export function guideHref(language: GuideLanguage, href: string) {
  return language === 'zh-Hans' ? chineseHref(href) : href;
}

export { copyFor, type GuideLanguage };
