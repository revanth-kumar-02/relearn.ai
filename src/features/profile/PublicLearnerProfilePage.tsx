import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  UserPlus,
  UserCheck,
  Clock,
  X,
  Lock,
  AlertCircle,
  ExternalLink,
  BookOpen,
  Award,
} from 'lucide-react';
import {
  fetchPublicLearnerProfile,
  PublicLearnerProfile,
} from '../../services/api/identityService';
import { friendService } from '../../services/api/friendService';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import Icon from '../../components/ui/Icon';
import { useSEO } from '../../hooks/useSEO';

type FriendRelationState =
  | { status: 'none' }
  | { status: 'self' }
  | { status: 'friends'; friendshipId: string }
  | { status: 'sent'; friendshipId: string }
  | { status: 'incoming'; friendshipId: string };

export const PublicLearnerProfilePage: React.FC = () => {
  const { publicId } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  useSEO({
    title: 'Learner Profile',
    description: 'View a shared learner profile on Relearn.ai.',
    noindex: true,
    nofollow: true,
  });

  const [profile, setProfile] = useState<PublicLearnerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [relation, setRelation] = useState<FriendRelationState>({ status: 'none' });
  const [actionLoading, setActionLoading] = useState(false);

  const loadRelation = useCallback(async (targetUserId: string) => {
    if (!user?.id) {
      setRelation({ status: 'none' });
      return;
    }
    if (user.id === targetUserId) {
      setRelation({ status: 'self' });
      return;
    }
    try {
      const [friends, incoming, sent] = await Promise.all([
        friendService.getFriends(user.id),
        friendService.getPendingRequests(user.id),
        friendService.getSentRequests(user.id),
      ]);
      const existingFriend = friends.find((f: any) => f.id === targetUserId);
      if (existingFriend) {
        setRelation({ status: 'friends', friendshipId: existingFriend.friendshipId });
        return;
      }
      const pendingIn = incoming.find((r: any) => r.requester_id === targetUserId);
      if (pendingIn) {
        setRelation({ status: 'incoming', friendshipId: pendingIn.id });
        return;
      }
      const pendingOut = sent.find((r: any) => r.receiver_id === targetUserId);
      if (pendingOut) {
        setRelation({ status: 'sent', friendshipId: pendingOut.id });
        return;
      }
      setRelation({ status: 'none' });
    } catch {
      // Keep current relation
    }
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await fetchPublicLearnerProfile(publicId || '');
        if (!active) return;
        setProfile(data);
        if (data.status === 'ok' && data.user_id) {
          await loadRelation(data.user_id);
        }
      } catch (err: any) {
        if (!active) return;
        setError(err?.message || 'Unable to load learner profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [publicId, loadRelation]);

  // Realtime friendship status sync
  useEffect(() => {
    if (!user?.id || !profile?.user_id || user.id === profile.user_id) return;
    const sub = friendService.subscribeToFriendships(user.id, () => {
      loadRelation(profile.user_id!);
    });
    return () => {
      sub.unsubscribe();
    };
  }, [user?.id, profile?.user_id, loadRelation]);

  const handleSendRequest = async () => {
    if (!user?.id || !profile?.username) return;
    setActionLoading(true);
    try {
      await friendService.sendFriendRequest(user.id, profile.username);
      showToast('Friend request sent!', 'success');
      if (profile.user_id) await loadRelation(profile.user_id);
    } catch (err: any) {
      showToast(err?.message || 'Could not send friend request.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAccept = async () => {
    if (relation.status !== 'incoming') return;
    setActionLoading(true);
    try {
      await friendService.acceptFriendRequest(relation.friendshipId);
      showToast('Friend request accepted!', 'success');
      if (profile?.user_id) await loadRelation(profile.user_id);
    } catch (err: any) {
      showToast(err?.message || 'Could not accept request.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelOrReject = async () => {
    if (relation.status !== 'sent' && relation.status !== 'incoming') return;
    setActionLoading(true);
    try {
      await friendService.rejectFriendRequest(relation.friendshipId);
      showToast(relation.status === 'sent' ? 'Request cancelled' : 'Request declined', 'info');
      if (profile?.user_id) await loadRelation(profile.user_id);
    } catch (err: any) {
      showToast(err?.message || 'Action failed.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background-light dark:bg-background-dark text-text-primary-light dark:text-text-primary-dark">
      <header className="border-b border-border-light dark:border-border-dark bg-white/80 dark:bg-stone-950/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-white">
              <Icon name="school" className="text-lg" />
            </div>
            <span className="font-bold text-base tracking-tight font-display">Relearn.ai</span>
          </Link>
          {user ? (
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors"
            >
              Go to Dashboard
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        {loading ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-text-secondary-light">Loading learner profile...</p>
          </div>
        ) : error ? (
          <div className="max-w-md mx-auto p-6 rounded-2xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-center space-y-3">
            <AlertCircle className="mx-auto text-red-500" size={28} />
            <h1 className="text-base font-bold">Unable to load profile</h1>
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          </div>
        ) : !profile || profile.status === 'not_found' ? (
          <div className="max-w-md mx-auto p-8 rounded-2xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark text-center space-y-3">
            <AlertCircle className="mx-auto text-stone-400" size={32} />
            <h1 className="text-lg font-bold">Learner Profile Not Found</h1>
            <p className="text-xs text-text-secondary-light">
              This public learner URL does not match an active Relearn.ai profile.
            </p>
          </div>
        ) : profile.status === 'private' ? (
          <div className="max-w-md mx-auto p-8 rounded-2xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark text-center space-y-3">
            <Lock className="mx-auto text-amber-500" size={32} />
            <h1 className="text-lg font-bold">Private Learner Profile</h1>
            <p className="text-xs text-text-secondary-light">
              This learner has disabled public profile visibility.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Portfolio Header */}
            <section className="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-stone-950 via-stone-900 to-stone-950 text-white border border-[#D4AF37]/30 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-stone-800 border-2 border-[#D4AF37] overflow-hidden flex items-center justify-center flex-shrink-0">
                  {profile.profile_picture ? (
                    <img src={profile.profile_picture} alt={profile.display_name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl font-bold text-[#D4AF37]">
                      {(profile.display_name || 'L').charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold">{profile.display_name}</h1>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
                      <ShieldCheck size={12} /> Level {profile.level || 1}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-stone-400 mt-1">
                    ID: {profile.public_profile_id}
                  </p>
                </div>
              </div>

              {/* Friend Connection Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-stone-950 text-xs font-bold hover:brightness-105 transition-all"
                  >
                    <UserPlus size={14} /> Sign in to Connect
                  </button>
                ) : relation.status === 'self' ? (
                  <Link
                    to="/profile"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-800 text-stone-200 text-xs font-semibold hover:bg-stone-700 transition-colors"
                  >
                    Manage My Identity
                  </Link>
                ) : relation.status === 'friends' ? (
                  <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-bold">
                    <UserCheck size={14} /> Friends
                  </span>
                ) : relation.status === 'sent' ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-semibold">
                      <Clock size={14} /> Request Sent
                    </span>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleCancelOrReject}
                      className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : relation.status === 'incoming' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleAccept}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      <UserCheck size={14} /> Accept Request
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleCancelOrReject}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <X size={14} /> Reject
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={handleSendRequest}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-stone-950 text-xs font-bold hover:brightness-105 transition-all disabled:opacity-50"
                  >
                    <UserPlus size={14} /> Add Friend
                  </button>
                )}
              </div>
            </section>

            {/* Learning Plans */}
            {profile.plans && profile.plans.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-black uppercase tracking-wider text-text-secondary-light flex items-center gap-1.5">
                  <BookOpen size={14} /> Active Learning Plans
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {profile.plans.map((plan) => (
                    <div
                      key={plan.id}
                      className="p-4 rounded-2xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary/10 text-primary">
                          {plan.subject}
                        </span>
                        <span className="text-[10px] text-text-secondary-light">{plan.difficulty}</span>
                      </div>
                      <h3 className="text-sm font-bold">{plan.title}</h3>
                      {typeof plan.progress === 'number' && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-text-secondary-light">
                            <span>Progress</span>
                            <span>{plan.progress}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                            <div className="h-full bg-primary rounded-full" style={{ width: `${plan.progress}%` }} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Verified Achievements */}
            {profile.credentials && profile.credentials.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-black uppercase tracking-wider text-text-secondary-light flex items-center gap-1.5">
                  <Award size={14} /> Verified Learning Achievements
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {profile.credentials.map((cred) => (
                    <Link
                      key={cred.credential_id}
                      to={`/verify/${cred.credential_id}`}
                      className="p-4 rounded-2xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark hover:border-primary/50 transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <ShieldCheck size={14} className="text-emerald-500" />
                          <span className="text-sm font-bold">{cred.badge_name}</span>
                        </div>
                        <p className="text-xs text-text-secondary-light">{cred.badge_description}</p>
                        <p className="text-[10px] font-mono text-stone-400">{cred.credential_id}</p>
                      </div>
                      <ExternalLink size={14} className="text-stone-400 flex-shrink-0 mt-1" />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicLearnerProfilePage;
