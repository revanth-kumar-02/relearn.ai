import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, XCircle, HelpCircle, ExternalLink } from 'lucide-react';
import { verifyCredential, CredentialVerificationResult } from '../../services/api/identityService';
import Icon from '../../components/ui/Icon';
import { useSEO } from '../../hooks/useSEO';

export const VerifyCredentialPage: React.FC = () => {
  const { credentialId } = useParams<{ credentialId: string }>();

  useSEO({
    title: 'Verify Credential',
    description: 'Verify a Relearn.ai learning credential.',
    noindex: true,
    nofollow: true,
  });
  const [result, setResult] = useState<CredentialVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await verifyCredential(credentialId || '');
        if (!active) return;
        setResult(res);
      } catch (err: any) {
        if (!active) return;
        setError(err?.message || 'Verification service unavailable.');
      } finally {
        if (active) setLoading(false);
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [credentialId]);

  const statusConfig = {
    verified: {
      icon: ShieldCheck,
      title: 'Verified Learning Achievement',
      color: 'text-emerald-500',
      bg: 'bg-emerald-500/10 border-emerald-500/30',
    },
    revoked: {
      icon: ShieldAlert,
      title: 'Credential Revoked',
      color: 'text-amber-500',
      bg: 'bg-amber-500/10 border-amber-500/30',
    },
    invalid: {
      icon: XCircle,
      title: 'Invalid Credential',
      color: 'text-red-500',
      bg: 'bg-red-500/10 border-red-500/30',
    },
    not_found: {
      icon: HelpCircle,
      title: 'Credential Not Found',
      color: 'text-stone-400',
      bg: 'bg-stone-500/10 border-stone-500/30',
    },
  }[result?.status || 'not_found'];

  const StatusIcon = statusConfig.icon;

  return (
    <div className="min-h-screen bg-background-light dark:bg-background-dark text-text-primary-light dark:text-text-primary-dark flex flex-col">
      <header className="border-b border-border-light dark:border-border-dark bg-white/80 dark:bg-stone-950/80 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-white">
              <Icon name="school" className="text-lg" />
            </div>
            <span className="font-bold text-base tracking-tight font-display">Relearn.ai</span>
          </Link>
          <span className="text-[11px] font-mono text-text-secondary-light">Credential Verification</span>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-12">
        {loading ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-text-secondary-light">Verifying credential against Relearn.ai records...</p>
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-center space-y-2">
            <p className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark p-6 sm:p-8 shadow-lg space-y-6">
            <div className={`p-4 rounded-2xl border flex items-center gap-3 ${statusConfig.bg}`}>
              <StatusIcon className={statusConfig.color} size={28} />
              <div>
                <h1 className="text-base font-bold">{statusConfig.title}</h1>
                <p className="text-[11px] font-mono text-text-secondary-light">
                  ID: {result?.credential_id || credentialId || 'Unknown'}
                </p>
              </div>
            </div>

            {result && (result.status === 'verified' || result.status === 'revoked') && (
              <div className="space-y-4 text-sm">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary-light">Achievement</p>
                  <p className="text-lg font-bold mt-0.5">{result.badge_name}</p>
                  <p className="text-xs text-text-secondary-light mt-1">{result.badge_description}</p>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border-light dark:border-border-dark text-xs">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary-light">Learner</p>
                    <p className="font-semibold mt-0.5">{result.learner_name || 'Private Learner'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary-light">Category</p>
                    <p className="font-semibold mt-0.5">{result.badge_category || 'Learning Achievement'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary-light">Date Awarded</p>
                    <p className="font-semibold mt-0.5">
                      {result.issued_at ? new Date(result.issued_at).toLocaleDateString() : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary-light">Issuing Platform</p>
                    <p className="font-semibold mt-0.5">{result.issuing_platform || 'Relearn.ai'}</p>
                  </div>
                </div>

                {result.public_profile_id && (
                  <Link
                    to={`/u/${result.public_profile_id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline pt-2"
                  >
                    View Learner Public Profile <ExternalLink size={12} />
                  </Link>
                )}

                <p className="text-[10px] text-text-secondary-light pt-2 border-t border-border-light dark:border-border-dark">
                  This record verifies an earned Relearn.ai learning achievement and does not represent an externally accredited academic or professional certification.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default VerifyCredentialPage;
