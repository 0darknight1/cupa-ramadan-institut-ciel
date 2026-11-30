import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import CupApp from './app/cup-app';
import './app/globals.css';
import type { Cup } from './lib/types';

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CIEL AppErrorBoundary:', error, info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <main className="container page-content">
          <div className="panel" style={{ padding: '28px' }}>
            <h1>Ramadan Cup — Erreur d’affichage</h1>
            <p className="muted-text" style={{ margin: '12px 0' }}>
              {this.state.error.message}
            </p>
            <button type="button" className="btn btn-navy" onClick={() => window.location.reload()}>
              Actualiser
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

const bootstrap = document.getElementById('cup-bootstrap');
if (!bootstrap) throw Error('Initialisation indisponible');
const initialCup = JSON.parse(bootstrap.textContent || '{}') as Cup;
createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <CupApp initialCup={initialCup} />
  </AppErrorBoundary>
);
