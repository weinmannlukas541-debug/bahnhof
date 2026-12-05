import React, { useState } from 'react';
import { Check, Copy, Database, ExternalLink, LogIn, RefreshCw, UserPlus, X } from 'lucide-react';
import schemaSql from '../../supabase_schema.sql?raw';
import { useStation } from '../contexts/StationContext';
import { SUPABASE_URL } from '../lib/supabase';

export function SupabaseAuthCard({
  onSuccess,
  title = 'Anmeldung am Bahnhofssystem',
  subtitle = 'Melden Sie sich mit Ihrem Supabase-Konto an oder registrieren Sie ein neues Mitarbeiterkonto.',
}: {
  onSuccess?: () => void;
  title?: string;
  subtitle?: string;
}) {
  const { signInWithEmail, signUpWithEmail, authError } = useStation();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setLocalMsg(null);
    setLocalErr(null);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onSuccess?.();
      } else {
        const res = await signUpWithEmail(email, password, displayName);
        if (res.needsConfirmation) {
          setLocalMsg(
            'Konto erstellt! Bitte bestätigen Sie Ihre E-Mail-Adresse (Postfach prüfen) oder aktivieren Sie automatische Bestätigung unter Supabase → Authentication → Providers → Email.'
          );
        } else {
          onSuccess?.();
        }
      }
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const errText = localErr || authError;

  return (
    <div>
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setLocalErr(null);
            setLocalMsg(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
            mode === 'signin'
              ? 'bg-slate-900 text-white dark:bg-red-600'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <LogIn className="h-3.5 w-3.5" />
          Anmelden
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setLocalErr(null);
            setLocalMsg(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
            mode === 'signup'
              ? 'bg-slate-900 text-white dark:bg-red-600'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Konto erstellen
        </button>
      </div>

      <h3 className="mt-4 text-lg font-bold text-slate-950 dark:text-white">{title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{subtitle}</p>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Name / Mitarbeitername
            </label>
            <input
              type="text"
              required
              placeholder="z.B. Max Mustermann"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            E-Mail-Adresse
          </label>
          <input
            type="email"
            required
            placeholder="name@bahnhof.de"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Passwort (mind. 6 Zeichen)
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        {errText && (
          <p className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {errText}
          </p>
        )}

        {localMsg && (
          <p className="border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            {localMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
        >
          {busy
            ? 'Wird verarbeitet...'
            : mode === 'signin'
              ? 'Anmelden'
              : 'Registrieren'}
        </button>
      </form>
    </div>
  );
}

export function SupabaseAuthModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="relative w-full max-w-md border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="absolute right-4 top-4 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
        <SupabaseAuthCard onSuccess={onClose} />
      </div>
    </div>
  );
}

export function SupabaseSetupModal({ onClose }: { onClose: () => void }) {
  const { retrySupabaseConnection, supabaseSchemaMissing } = useStation();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  const projectRef = SUPABASE_URL.replace('https://', '').split('.')[0];
  const sqlEditorUrl = `https://supabase.com/dashboard/project/${projectRef}/sql/new`;

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      await retrySupabaseConnection();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <Database className="h-5 w-5 text-red-600" />
            <div>
              <p className="text-xs font-semibold text-red-600">Supabase Datenbank-Einrichtung</p>
              <h2 className="text-xl font-bold text-slate-950 dark:text-white">
                Tabellen &amp; Echtzeit-Regeln in Supabase anlegen
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <p>
            Station OS ist bereits mit Ihrem Supabase-Projekt (
            <code className="font-mono text-xs">{SUPABASE_URL}</code>) verbunden. Damit Züge,
            Durchsagen, Fahrkarten, Benutzerrollen und Echtzeit-Updates gespeichert werden können,
            führen Sie bitte das folgende SQL-Skript einmalig im <strong>Supabase SQL Editor</strong> aus:
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void copySql()}
              className="inline-flex items-center gap-2 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'SQL-Skript kopiert!' : 'SQL-Skript kopieren'}
            </button>

            <a
              href={sqlEditorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-4 w-4" />
              Supabase SQL Editor öffnen
            </a>

            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheck()}
              className="inline-flex items-center gap-2 border border-emerald-600 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Prüft...' : 'Verbindung erneut prüfen'}
            </button>
          </div>

          {!supabaseSchemaMissing && (
            <div className="border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              Alle Supabase-Tabellen wurden erfolgreich erkannt! Sie können sich jetzt anmelden und Beispieldaten laden.
            </div>
          )}

          <pre className="max-h-72 overflow-auto border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200 dark:border-slate-800">
            {schemaSql}
          </pre>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
