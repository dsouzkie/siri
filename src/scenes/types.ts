export type ExitVia = 'continue' | 'skip' | 'menu' | 'jump';

export interface SceneProps {
  sceneKey: string;
  onContinue: (via?: 'continue' | 'skip') => void;
  onJumpTo: (sceneKey: string, via?: 'menu' | 'jump') => void;
  onOpenMiniGame: () => void;
}
