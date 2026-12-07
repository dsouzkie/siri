import configData from '@content/config.json';
import timelineData from '@content/timeline.json';
import jokesData from '@content/jokes.json';
import couponsData from '@content/coupons.json';
import balloonMessagesData from '@content/balloon-messages.json';
import twentyOneData from '@content/twentyone.json';
import letterRaw from '@content/letter.md?raw';

export interface TimelineEntry {
  date: string;
  title: string;
  caption: string;
  image: string;
  age?: number;
}

export interface JokeEntry {
  id: string;
  title: string;
  hint: string;
  reveal: string;
}

export interface CouponEntry {
  id: string;
  title: string;
  description: string;
  emoji: string;
  special?: boolean;
}

export interface TwentyOneItem {
  n: number;
  text: string;
}

export const siteConfig = configData;
export const timelineEntries: TimelineEntry[] = timelineData;
export const jokeEntries: JokeEntry[] = jokesData;
export const couponEntries: CouponEntry[] = couponsData;
export const balloonMessages: string[] = balloonMessagesData;
export const twentyOneItems: TwentyOneItem[] = twentyOneData;
export const letterMarkdown: string = letterRaw;
