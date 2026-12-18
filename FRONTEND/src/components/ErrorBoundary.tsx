import { Component, type ReactNode } from "react";

/** Evita que un error en una vista deje toda la aplicación en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    const lang = (document.documentElement.lang || "es").slice(0, 2);
    const T =
      lang === "pt"
        ? { title: "Algo falhou ao mostrar esta tela", retry: "Tentar novamente", chat: "Ir para o chat" }
        : lang === "en"
          ? { title: "Something went wrong showing this view", retry: "Retry", chat: "Go to chat" }
          : { title: "Algo falló al mostrar esta vista", retry: "Reintentar", chat: "Ir al chat" };
    return (
      <div className="page">
        <div className="card">
          <h2>{T.title}</h2>
          <p className="small muted">
            <code>{this.state.error.message}</code>
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}>
              {T.retry}
            </button>
            <a className="btn btn-ghost" href="#/chat">
              {T.chat}
            </a>
          </div>
        </div>
      </div>
    );
  }
}
