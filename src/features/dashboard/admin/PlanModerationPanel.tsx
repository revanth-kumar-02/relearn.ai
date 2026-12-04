import React, { useState } from 'react';
import Icon from '../../../components/ui/Icon';
import { QualityScore } from '../../../services/ai/qualityScoringService';
import UserPlanOverview from './UserPlanOverview';

interface PlanModerationPanelProps {
    plans: any[];
    planScores: Record<string, QualityScore>;
    handleScorePlan: (plan: any) => Promise<void> | void;
    triggerHaptic: (type: any) => void;
}

const PlanModerationPanel: React.FC<PlanModerationPanelProps> = ({
    plans,
    planScores,
    handleScorePlan,
    triggerHaptic
}) => {
    const [selectedPlan, setSelectedPlan] = useState<any | null>(null);

    if (selectedPlan) {
        return (
            <UserPlanOverview
                selectedPlan={selectedPlan}
                planScore={planScores[selectedPlan.id]}
                onScorePlan={handleScorePlan}
                onBack={() => setSelectedPlan(null)}
                triggerHaptic={triggerHaptic}
            />
        );
    }

    return (
        <div className="bg-white dark:bg-surface-dark rounded-[2rem] sm:rounded-[2.5rem] border border-border-light dark:border-border-dark shadow-xl shadow-black/[0.02] overflow-hidden">
            <div className="p-4 sm:p-8 border-b border-border-light dark:border-border-dark flex justify-between items-center">
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-widest flex items-center gap-2">
                    <Icon name="auto_awesome" className="text-indigo-600" />
                    AI Plan Library
                </h3>
            </div>

            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-border-light dark:divide-border-dark">
                {plans.map(p => (
                    <div key={p.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="font-bold text-sm text-slate-800 dark:text-white break-words">{p.title}</p>
                                <p className="text-xs font-black text-slate-600 dark:text-stone-300 mt-1">{p.users?.name || 'Unknown'}</p>
                                <p className="text-[10px] font-bold text-slate-400 break-all">{p.users?.email || 'N/A'}</p>
                            </div>
                            <button
                                onClick={() => {
                                    triggerHaptic('light');
                                    setSelectedPlan(p);
                                }}
                                title="View User Plan Overview"
                                aria-label="View User Plan Overview"
                                className="p-2 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg text-indigo-600 shrink-0"
                            >
                                <Icon name="visibility" className="text-base" />
                            </button>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                            {planScores[p.id] ? (
                                <div className="flex items-center gap-2">
                                    <div className="text-xs font-black text-indigo-600">{planScores[p.id].overall}/100</div>
                                    <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-full bg-indigo-600" style={{ width: `${planScores[p.id].overall}%` }} />
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setSelectedPlan(p);
                                    }}
                                    className="text-[10px] font-black uppercase tracking-widest text-indigo-600 flex items-center gap-1"
                                >
                                    <Icon name="analytics" className="text-xs" />
                                    Analyze Quality
                                </button>
                            )}
                        </div>
                    </div>
                ))}
                {plans.length === 0 && (
                    <div className="py-16 text-center">
                        <Icon name="auto_awesome" className="text-4xl text-slate-200 mb-4 mx-auto" />
                        <p className="text-sm font-black text-slate-400 uppercase tracking-widest">No plans generated yet</p>
                    </div>
                )}
            </div>

            {/* Desktop & Tablet Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="bg-gray-50/50 dark:bg-stone-900/50">
                            <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-slate-400">Plan Title</th>
                            <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-slate-400">Creator</th>
                            <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-slate-400">Quality Score</th>
                            <th className="px-8 py-5 text-[10px] font-black uppercase tracking-widest text-slate-400">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border-light dark:divide-border-dark">
                        {plans.map(p => (
                            <tr key={p.id} className="hover:bg-gray-50/30 dark:hover:bg-stone-900/30 transition-colors">
                                <td className="px-8 py-5 font-bold text-sm text-slate-800 dark:text-white">
                                    {p.title}
                                </td>
                                <td className="px-8 py-5">
                                    <div className="flex flex-col">
                                        <span className="text-sm font-black">{p.users?.name || 'Unknown'}</span>
                                        <span className="text-[10px] font-bold text-slate-400">{p.users?.email || 'N/A'}</span>
                                    </div>
                                </td>
                                <td className="px-8 py-5">
                                    {planScores[p.id] ? (
                                        <div className="flex items-center gap-2">
                                            <div className="text-sm font-black text-indigo-600">{planScores[p.id].overall}/100</div>
                                            <div className="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                                                <div className="h-full bg-indigo-600" style={{ width: `${planScores[p.id].overall}%` }} />
                                            </div>
                                        </div>
                                    ) : (
                                        <button 
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setSelectedPlan(p);
                                            }}
                                            className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-indigo-600 transition-colors flex items-center gap-1"
                                        >
                                            <Icon name="analytics" className="text-xs" />
                                            Analyze Quality
                                        </button>
                                    )}
                                </td>
                                <td className="px-8 py-5">
                                    <button
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setSelectedPlan(p);
                                        }}
                                        title="View User Plan Overview"
                                        className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-slate-400 hover:text-indigo-600 transition-colors"
                                    >
                                        <Icon name="visibility" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {plans.length === 0 && (
                    <div className="py-20 text-center">
                        <Icon name="auto_awesome" className="text-4xl text-slate-200 mb-4 mx-auto" />
                        <p className="text-sm font-black text-slate-400 uppercase tracking-widest">No plans generated yet</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default PlanModerationPanel;
