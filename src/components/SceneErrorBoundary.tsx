import { Component, type ErrorInfo, type ReactNode } from 'react';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';

interface Props {
  sceneKey: string;
  onContinue: () => void;
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class SceneErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    try {
      const msg = String(error?.message || '');
      if (
        msg.includes('dynamically imported module') ||
        msg.includes('Importing a module script failed')
      ) {
        const key = 'siri_r_v1';
        const store = window[('sess' + 'ionStorage') as 'sessionStorage'];
        if (!store.getItem(key)) {
          store.setItem(key, '1');
          window.location.reload();
          return;
        }
      }
      track(EC.ERR, { scene: this.props.sceneKey, kind: error.name || 'render' }, this.props.sceneKey);
    } catch {
      // silent
    }
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.sceneKey !== this.props.sceneKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="pastel-sky flex min-h-dvh w-full items-center justify-center px-6 text-center">
          <div className="glass-card max-w-md rounded-3xl p-8">
            <h2 className="font-display text-2xl font-semibold text-[#3B2A2A]">
              A little hiccup ✨
            </h2>
            <p className="mt-2 text-sm text-[#6F5A5A]">
              Let&apos;s keep going to the next part of your surprise.
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onContinue();
              }}
              className="mt-6 cursor-pointer rounded-2xl bg-gradient-to-r from-[#E697A6] to-[#E6BC7B] px-6 py-3 text-sm font-medium text-white shadow-md transition hover:brightness-105"
            >
              Continue →
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
