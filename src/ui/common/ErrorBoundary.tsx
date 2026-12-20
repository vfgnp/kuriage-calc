import { Component, type ComponentChildren } from 'preact';

/** 描画中の例外を、その区画だけ「表示できませんでした」に差し替える（基本設計書 7章）。 */
export class ErrorBoundary extends Component<
  { children: ComponentChildren; onError?: ((e: unknown) => void) | undefined; fallback?: ComponentChildren },
  { failed: boolean }
> {
  override state = { failed: false };

  override componentDidCatch(error: unknown) {
    this.setState({ failed: true });
    this.props.onError?.(error);
  }

  override render() {
    if (this.state.failed) return this.props.fallback ?? <p class="msg msg-error">表示できませんでした</p>;
    return this.props.children;
  }
}
