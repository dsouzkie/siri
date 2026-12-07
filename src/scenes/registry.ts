import { lazy, type ComponentType } from 'react';
import type { SceneProps } from '@/scenes/types';
import { IntroScene } from '@/scenes/IntroScene';
import { BalloonsScene } from '@/scenes/BalloonsScene';
import { TimelineScene } from '@/scenes/TimelineScene';
import { JokesScene } from '@/scenes/JokesScene';
import { LetterScene } from '@/scenes/LetterScene';
import { WishJarScene } from '@/scenes/WishJarScene';
import { CouponsScene } from '@/scenes/CouponsScene';
import { FinaleScene } from '@/scenes/FinaleScene';

// Lazy-load heavier interactive/canvas/media scenes
const CakeScene = lazy(() => import('@/scenes/CakeScene'));
const VideoScene = lazy(() => import('@/scenes/VideoScene'));
const StarMapScene = lazy(() => import('@/scenes/StarMapScene'));
const MiniGameScene = lazy(() => import('@/scenes/MiniGameScene'));

export const SCENE_REGISTRY: Record<string, ComponentType<SceneProps>> = {
  intro: IntroScene,
  balloons: BalloonsScene,
  cake: CakeScene,
  timeline: TimelineScene,
  jokes: JokesScene,
  letter: LetterScene,
  video: VideoScene,
  wishes: WishJarScene,
  starmap: StarMapScene,
  coupons: CouponsScene,
  finale: FinaleScene,
  minigame: MiniGameScene,
};
