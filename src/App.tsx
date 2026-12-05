import { useEffect, useState } from 'react';
import { SystemAdminView } from './components/admin/SystemAdminView';
import { DisplayBoardView } from './components/display/DisplayBoardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StaffPosView } from './components/pos/StaffPosView';
import { StartMenu } from './components/StartMenu';
import { StationProvider } from './contexts/StationContext';
import type { AppModule } from './types/station';

function parseInitialRoute(): { mode: AppModule; displayId?: string } {
  const params = new URLSearchParams(window.location.search);
  const rawMode = params.get('mode');
  const displayId = params.get('displayId') || undefined;
  if (rawMode === 'pos' || rawMode === 'admin' || rawMode === 'display') {
    return { mode: rawMode, displayId };
  }
  return { mode: 'start' };
}

function StationRouter() {
  const initial = parseInitialRoute();
  const [module, setModule] = useState<AppModule>(initial.mode);
  const [displayId, setDisplayId] = useState<string | undefined>(initial.displayId);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('station_os_dark_mode') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('station_os_dark_mode', darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const selectModule = (next: AppModule, nextDisplayId?: string) => {
    setModule(next);
    if (nextDisplayId) setDisplayId(nextDisplayId);
    const url = new URL(window.location.href);
    if (next === 'start') {
      url.searchParams.delete('mode');
      url.searchParams.delete('displayId');
    } else {
      url.searchParams.set('mode', next);
      if (next === 'display' && nextDisplayId) {
        url.searchParams.set('displayId', nextDisplayId);
      } else {
        url.searchParams.delete('displayId');
      }
    }
    window.history.replaceState({}, '', url.toString());
  };

  if (module === 'admin') {
    return (
      <SystemAdminView
        onBackToStart={() => selectModule('start')}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  if (module === 'display') {
    return (
      <DisplayBoardView
        initialDisplayId={displayId}
        onBackToStart={() => selectModule('start')}
      />
    );
  }

  if (module === 'pos') {
    return (
      <StaffPosView
        onBackToStart={() => selectModule('start')}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  return (
    <StartMenu
      onSelectModule={selectModule}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StationProvider>
        <StationRouter />
      </StationProvider>
    </ErrorBoundary>
  );
}
