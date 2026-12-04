import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../../../components/ui/Icon';
import { adminService } from '../../../services/api/adminService';
import { QualityScore } from '../../../services/ai/qualityScoringService';
import { Task } from '../../../types';

interface UserPlanOverviewProps {
    selectedPlan: any;
    planScore?: QualityScore;
    onScorePlan: (plan: any) => Promise<void> | void;
    onBack: () => void;
    triggerHaptic: (type: any) => void;
}

interface DaySummary {
    date: string;
    tasks: Task[];
    completedCount: number;
    status: 'completed' | 'pending' | 'missed';
    lastCompletedAt?: string;
}

const formatDate = (value?: string | null): string => {
    if (!value) return 'N/A';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
};

const formatDateTime = (value?: string | null): string => {
    if (!value) return 'N/A';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const UserPlanOverview: React.FC<UserPlanOverviewProps> = ({
    selectedPlan,
    planScore,
    onScorePlan,
    onBack,
    triggerHaptic
}) => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [scoring, setScoring] = useState(false);
    const [overviewData, setOverviewData] = useState<{
        plan: any;
        user: any;
        tasks: Task[];
        recentActivity: any[];
    } | null>(null);

    const loadOverview = async () => {
        setLoading(true);
        setError(null);
        try {
            const fallbackUserId = selectedPlan?.userId || selectedPlan?.users?.id;
            const data = await adminService.getPlanOverview(selectedPlan.id, fallbackUserId);
            setOverviewData(data);
        } catch (err: any) {
            setError(err?.message || 'Failed to load plan overview.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (selectedPlan?.id) {
            loadOverview();
        }
    }, [selectedPlan?.id]);

    const plan = overviewData?.plan || selectedPlan;
    const user = overviewData?.user || selectedPlan?.users || null;
    const tasks: Task[] = overviewData?.tasks || [];
    const recentActivity = overviewData?.recentActivity || [];

    const progressStats = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];

        // Group tasks by dueDate
        const dayMap = new Map<string, Task[]>();
        for (const task of tasks) {
            const key = task.dueDate || 'Unscheduled';
            const existing = dayMap.get(key) || [];
            existing.push(task);
            dayMap.set(key, existing);
        }

        const sortedDates = Array.from(dayMap.keys()).sort((a, b) => a.localeCompare(b));
        const daySummaries: DaySummary[] = sortedDates.map((date) => {
            const dayTasks = dayMap.get(date) || [];
            const completedTasks = dayTasks.filter((t) => t.status === 'Completed');
            const allCompleted = dayTasks.length > 0 && completedTasks.length === dayTasks.length;

            let status: 'completed' | 'pending' | 'missed' = 'pending';
            if (allCompleted) {
                status = 'completed';
            } else if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date < todayStr) {
                status = 'missed';
            }

            const completedTimes = completedTasks
                .map((t) => t.completedAt)
                .filter((v): v is string => Boolean(v))
                .sort();

            return {
                date,
                tasks: dayTasks,
                completedCount: completedTasks.length,
                status,
                lastCompletedAt: completedTimes[completedTimes.length - 1]
            };
        });

        const totalPlannedDays =
            typeof plan?.totalDays === 'number' && plan.totalDays > 0
                ? plan.totalDays
                : daySummaries.length;

        const completedDaysFromTasks = daySummaries.filter((d) => d.status === 'completed').length;
        const completedDays =
            tasks.length > 0
                ? Math.min(completedDaysFromTasks, totalPlannedDays || completedDaysFromTasks)
                : Math.min(Math.max(0, plan?.completedDays || 0), totalPlannedDays);

        const remainingDays = Math.max(0, totalPlannedDays - completedDays);
        const completionPct =
            totalPlannedDays > 0 ? Number(((completedDays / totalPlannedDays) * 100).toFixed(2)) : 0;

        const completedTaskCount = tasks.filter((t) => t.status === 'Completed').length;
        const inProgressTaskCount = tasks.filter((t) => t.status === 'In Progress').length;

        let progressStatus = 'Not Started';
        if (plan?.status === 'completed' || (totalPlannedDays > 0 && completedDays >= totalPlannedDays)) {
            progressStatus = 'Completed';
        } else if (completedDays > 0 || completedTaskCount > 0 || inProgressTaskCount > 0) {
            progressStatus = 'In Progress';
        }

        const startDate = sortedDates.find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || null;

        const activityTimestamps = [
            ...tasks.map((t) => t.completedAt).filter((v): v is string => Boolean(v)),
            ...recentActivity.map((a) => a.time).filter((v): v is string => Boolean(v)),
            plan?.updatedAt
        ]
            .filter((v): v is string => Boolean(v))
            .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

        const lastActivityDate = activityTimestamps[0] || null;

        return {
            totalPlannedDays,
            completedDays,
            remainingDays,
            completionPct,
            progressStatus,
            startDate,
            lastActivityDate,
            daySummaries,
            completedTaskCount
        };
    }, [tasks, plan, recentActivity]);

    const handleRunQualityScore = async () => {
        setScoring(true);
        try {
            await onScorePlan(plan);
        } finally {
            setScoring(false);
        }
    };

    const statusBadgeClass = (status?: string) => {
        const normalized = (status || '').toLowerCase();
        if (normalized === 'completed') {
            return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
        }
        if (normalized === 'active' || normalized === 'in progress') {
            return 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20';
        }
        if (normalized === 'archived' || normalized === 'cancelled') {
            return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
        }
        return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    };

    return (
        <div className="space-y-6">
            {/* Top Bar */}
            <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                    <button
                        onClick={() => {
                            triggerHaptic('light');
                            onBack();
                        }}
                        className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-stone-900 hover:bg-gray-200 dark:hover:bg-stone-800 text-xs font-black uppercase tracking-widest text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors shrink-0"
                    >
                        <Icon name="arrow_back" className="text-sm" />
                        Back to Plans
                    </button>
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                                {plan?.title || 'Untitled Plan'}
                            </h2>
                            <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${statusBadgeClass(
                                    plan?.status
                                )}`}
                            >
                                {plan?.status || 'Unknown'}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            User Plan Overview &amp; Progress Inspection
                        </p>
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-16 flex flex-col items-center justify-center gap-4">
                    <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                        Loading plan overview...
                    </p>
                </div>
            ) : error ? (
                <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-rose-500/30 p-10 text-center space-y-4">
                    <Icon name="error_outline" className="text-4xl text-rose-500 mx-auto" />
                    <p className="text-sm font-bold text-rose-400">{error}</p>
                    <button
                        onClick={loadOverview}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-widest transition-colors"
                    >
                        Retry
                    </button>
                </div>
            ) : (
                <>
                    {/* User & Plan Information Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* User Information */}
                        <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 space-y-5">
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                                <Icon name="person" className="text-indigo-500 text-base" />
                                User Information
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Full Name
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {user?.name || 'Unknown'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Email Address
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 break-all">
                                        {user?.email || 'N/A'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        User ID
                                    </p>
                                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-1 break-all">
                                        {user?.id || plan?.userId || 'N/A'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Last Active
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {formatDateTime(user?.last_active_at || progressStats.lastActivityDate)}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Plan Information */}
                        <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 space-y-5">
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                                <Icon name="menu_book" className="text-indigo-500 text-base" />
                                Plan Information
                            </h3>
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                {plan?.description || 'No description provided.'}
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Created
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {formatDate(plan?.createdAt || plan?.created_at)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Start Date
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {formatDate(progressStats.startDate)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Duration
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {progressStats.totalPlannedDays} days
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Total Tasks
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {tasks.length}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Subject
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {plan?.subject || 'General'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Difficulty
                                    </p>
                                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                                        {plan?.difficulty || 'N/A'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Learning Progress & Visualization */}
                    <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                                <Icon name="trending_up" className="text-emerald-500 text-base" />
                                Learning Progress
                            </h3>
                            <span
                                className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border self-start sm:self-auto ${statusBadgeClass(
                                    progressStats.progressStatus
                                )}`}
                            >
                                {progressStats.progressStatus}
                            </span>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-stone-900/60 border border-border-light dark:border-border-dark">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Planned Days
                                </p>
                                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                                    {progressStats.totalPlannedDays}
                                </p>
                            </div>
                            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-stone-900/60 border border-border-light dark:border-border-dark">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Completed Days
                                </p>
                                <p className="text-2xl font-black text-emerald-500 mt-1">
                                    {progressStats.completedDays}
                                </p>
                            </div>
                            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-stone-900/60 border border-border-light dark:border-border-dark">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Remaining Days
                                </p>
                                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                                    {progressStats.remainingDays}
                                </p>
                            </div>
                            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-stone-900/60 border border-border-light dark:border-border-dark">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Completion
                                </p>
                                <p className="text-2xl font-black text-indigo-500 mt-1">
                                    {progressStats.completionPct}%
                                </p>
                            </div>
                            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-stone-900/60 border border-border-light dark:border-border-dark col-span-2 sm:col-span-1">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Last Activity
                                </p>
                                <p className="text-xs font-bold text-slate-900 dark:text-white mt-2">
                                    {formatDate(progressStats.lastActivityDate)}
                                </p>
                            </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="space-y-2">
                            <div className="flex justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                                <span>
                                    {progressStats.completedDays} of {progressStats.totalPlannedDays} days completed
                                </span>
                                <span>{progressStats.completionPct}%</span>
                            </div>
                            <div className="w-full h-3 bg-gray-100 dark:bg-stone-900 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-indigo-600 transition-all duration-500 rounded-full"
                                    style={{ width: `${Math.min(100, progressStats.completionPct)}%` }}
                                />
                            </div>
                        </div>

                        {/* Day-by-Day Status & Chronological Timeline */}
                        {progressStats.daySummaries.length > 0 ? (
                            <div className="space-y-4 pt-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">
                                        Chronological Progress Timeline
                                    </h4>
                                    <div className="flex items-center gap-4 text-[10px] font-black uppercase tracking-widest">
                                        <span className="flex items-center gap-1.5 text-emerald-500">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                            Completed
                                        </span>
                                        <span className="flex items-center gap-1.5 text-amber-500">
                                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                                            Missed
                                        </span>
                                        <span className="flex items-center gap-1.5 text-slate-400">
                                            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
                                            Pending
                                        </span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                                    {progressStats.daySummaries.map((day, idx) => {
                                        const badgeColor =
                                            day.status === 'completed'
                                                ? 'border-emerald-500/30 bg-emerald-500/5'
                                                : day.status === 'missed'
                                                ? 'border-amber-500/30 bg-amber-500/5'
                                                : 'border-border-light dark:border-border-dark bg-gray-50/50 dark:bg-stone-900/40';

                                        const dotColor =
                                            day.status === 'completed'
                                                ? 'bg-emerald-500'
                                                : day.status === 'missed'
                                                ? 'bg-amber-500'
                                                : 'bg-slate-500';

                                        return (
                                            <div
                                                key={day.date}
                                                className={`p-3.5 rounded-xl border ${badgeColor} flex items-center justify-between gap-3`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                                                        <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                                            Day {idx + 1} · {formatDate(day.date)}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                                                        {day.completedCount}/{day.tasks.length} tasks completed
                                                    </p>
                                                </div>
                                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 shrink-0">
                                                    {day.status}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div className="p-6 rounded-2xl bg-gray-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark text-center">
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                                    No daily task records found for this plan yet
                                </p>
                            </div>
                        )}
                    </div>

                    {/* AI Quality Analysis Section (Preserved Separately) */}
                    <div className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                                    <Icon name="analytics" className="text-indigo-500 text-base" />
                                    AI Quality Analysis
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                    Automated curriculum quality evaluation for this plan.
                                </p>
                            </div>
                            <button
                                onClick={handleRunQualityScore}
                                disabled={scoring}
                                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors self-start sm:self-auto"
                            >
                                <Icon name="analytics" className="text-sm" />
                                {scoring ? 'Scoring...' : planScore ? 'Re-run Quality Score' : 'Run Quality Score'}
                            </button>
                        </div>

                        {planScore ? (
                            <div className="space-y-4 pt-2">
                                <div className="flex items-center gap-4">
                                    <div className="text-3xl font-black text-indigo-500">
                                        {planScore.overall}/100
                                    </div>
                                    <div className="flex-1 h-3 bg-gray-100 dark:bg-stone-900 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-indigo-600 rounded-full"
                                            style={{ width: `${planScore.overall}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Quality score has not been computed yet. Click &ldquo;Run Quality Score&rdquo; to evaluate.
                            </p>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export default UserPlanOverview;
