import type { Lang } from '../core/types';
import { helpRu } from './help.ru';
import { helpEn } from './help.en';
import { wikiRu } from './wiki.ru';
import { wikiEn } from './wiki.en';

export const helpText: Record<Lang, typeof helpRu> = { ru: helpRu, en: helpEn };
export const wikiText: Record<Lang, typeof wikiRu> = { ru: wikiRu, en: wikiEn };
