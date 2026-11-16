import React, { useState } from 'react';
import { Lock, LogIn } from 'lucide-react';
import { signInWithEmailPassword } from '../../lib/supabase';
import './AuthGate.scss';

interface AuthGateProps {
  onSuccess: () => void;
  onContinueOffline?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSuccess, onContinueOffline }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await signInWithEmailPassword(email.trim(), password);
      if (result.error || !result.session) {
        setError(result.error || 'Sign-in failed. Please check your credentials.');
      } else {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-gate-screen">
      <div className="auth-gate-card">
        <div className="auth-gate-header">
          <span className="archival-overline text-accent">
            <Lock size={10} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
            PRIVATE ARCHIVE // SUPABASE AUTH
          </span>
          <h1 className="auth-gate-title">Closet Sign In</h1>
          <p className="auth-gate-subtitle">
            Sign in with your Supabase account to sync your wardrobe, outfits, and photos.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="auth-gate-form">
          <div className="form-group">
            <label htmlFor="auth-email" className="field-label font-mono">
              EMAIL
            </label>
            <input
              id="auth-email"
              type="email"
              className="field-input font-mono"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="auth-password" className="field-label font-mono">
              PASSWORD
            </label>
            <input
              id="auth-password"
              type="password"
              className="field-input font-mono"
              placeholder="••••••••"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && <div className="auth-error-msg font-mono">{error}</div>}

          <button
            type="submit"
            className="archival-btn-primary auth-submit-btn"
            disabled={isSubmitting}
          >
            <LogIn size={13} />
            {isSubmitting ? 'SIGNING IN...' : 'SIGN IN'}
          </button>
        </form>

        {onContinueOffline && (
          <button
            type="button"
            className="auth-offline-link font-mono"
            onClick={onContinueOffline}
          >
            Continue in local-only mode (cloud sync disabled)
          </button>
        )}
      </div>
    </div>
  );
};
