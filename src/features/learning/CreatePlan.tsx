import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { generateLearningPlan } from '../../services/ai/planGeneratorService';
import { generatePlanCoverImage } from '../../services/ai/imageService';
import { createFallbackSVG } from '../../utils/createFallbackImage';
import { useData } from '../../contexts/DataContext';
import { searchUsers } from '../../services/api/dataService';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { triggerHaptic } from '../../utils/haptics';
import { Plan, Task, User } from '../../types/index';
import Icon from '../../components/ui/Icon';
import ActivePlanModal from '../../components/common/ActivePlanModal';
import { getContentLanguageLabel } from '../../services/api/youtubeService';
import PlanRateLimitModal from '../../components/common/PlanRateLimitModal';
import { checkPlanCreationLimit } from '../../utils/planRateLimiter';

const CreatePlan: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { addPlanWithTasks, updatePlan, contentLanguage, plans } = useData();
    const { showToast } = useToast();
    
    const [prompt, setPrompt] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showActivePlanModal, setShowActivePlanModal] = useState(false);
    const [showRateLimitModal, setShowRateLimitModal] = useState(false);
    const [rateLimitCooldown, setRateLimitCooldown] = useState<string | null>(null);
    const activePlan = useMemo(() => plans.find(p => p.status === 'active'), [plans]);
    const abortControllerRef = useRef<AbortController | null>(null);

    // AI Inputs
    const [aiDuration, setAiDuration] = useState(30);
    const [dailyGoalMins, setDailyGoalMins] = useState(45);
    const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
    const [isTeamPlan, setIsTeamPlan] = useState(false);
    const [teamInvites, setTeamInvites] = useState<User[]>([]);
    const [inviteQuery, setInviteQuery] = useState('');
    const [searchResults, setSearchResults] = useState<User[]>([]);
    const [isSearching, setIsSearching] = useState(false);

    useEffect(() => {
        if (!inviteQuery.trim() || inviteQuery.length < 2) {
            setSearchResults([]);
            return;
        }
        const timer = setTimeout(async () => {
            setIsSearching(true);
            try {
                const users = await searchUsers(inviteQuery.trim());
                setSearchResults(users);
            } catch(e) {} finally {
                setIsSearching(false);
            }
        }, 400);
        return () => clearTimeout(timer);
    }, [inviteQuery]);

    useEffect(() => {
        // Cleanup on unmount - cancel any pending AI request
        return () => {
            if (abortControllerRef.current) {
                console.log("[CreatePlan] Component unmounting, aborting AI request...");
                abortControllerRef.current.abort();
            }
        };
    }, []);

    const handleGenerate = async () => {
        const cleanPrompt = prompt.trim();
        if (!cleanPrompt) {
            showToast("What's on your mind? Add a topic to get started.", "warning");
            return;
        }

        // Enforcement: Only one active plan allowed
        if (activePlan) {
            setShowActivePlanModal(true);
            triggerHaptic('warning');
            return;
        }

        // Enforcement: Rate Limit (3 plans per 48 hours)
        const rateLimit = checkPlanCreationLimit(plans);
        if (!rateLimit.allowed) {
            setRateLimitCooldown(rateLimit.cooldownText);
            setShowRateLimitModal(true);
            triggerHaptic('warning');
            return;
        }
        
        if (cleanPrompt.length > 1000) {
            showToast("Prompt is too long (max 1000 characters)", "warning");
            return;
        }

        setIsLoading(true);
        
        // Initialize AbortController
        abortControllerRef.current = new AbortController();

        try {
            const safePrompt = cleanPrompt;
            const userContext = user ? `
          Academic Level: ${user.academicLevel}
          Learning Goals: ${user.learningGoals?.join(', ')}
          Strong Subjects: ${user.strongSubjects?.join(', ')}
          Weak Subjects: ${user.weakSubjects?.join(', ')}
          Preferred Study Time: ${user.preferredStudyTime}
        ` : undefined;

            const result = await generateLearningPlan(
                safePrompt, 
                aiDuration, 
                difficulty, 
                undefined, 
                getContentLanguageLabel(contentLanguage),
                userContext, 
                abortControllerRef.current.signal
            );

            let parsedData;
            try {
                parsedData = JSON.parse(result);
            } catch (e) {
                console.error("JSON Parse Error", e);
                showToast("We caught a small hiccup while structuring your plan. Let's give it another try.", "error");
                setIsLoading(false);
                return;
            }

            const planId = crypto.randomUUID();
            const planTitle = parsedData.title || `Learn ${prompt.slice(0, 30)}...`;
            let planDays = parsedData.days || parsedData.dailyTopics || [];

            if (!Array.isArray(planDays) || planDays.length === 0) {
                showToast("We had trouble mapping out your plan. Let's try again.", "error");
                setIsLoading(false);
                return;
            }

            const resolvedSubject = parsedData.subject || prompt.trim() || "General Study";
            const immediateCover = createFallbackSVG(planTitle, resolvedSubject);

            const newPlan: Plan = {
                id: planId,
                title: planTitle,
                description: parsedData.description,
                subject: resolvedSubject,
                totalDays: planDays.length,
                completedDays: 0,
                progress: 0,
                dailyGoalMins: dailyGoalMins,
                difficulty: difficulty,
                coverImage: immediateCover,
                status: 'active',
                isTeamPlan: isTeamPlan,
                teamMembers: isTeamPlan ? [user?.id || 'me', ...teamInvites.map(u => u.id)] : [],
                updatedAt: new Date().toISOString(),
                language: contentLanguage
            };

            const newTasks: Task[] = planDays.map((item: any, index: number) => {
                const date = new Date();
                date.setDate(date.getDate() + index);
                
                const topicName = item.topic || item.title || item.subject || `Topic ${index + 1}`;
                const description = item.guidance || item.description || item.summary || `Study ${topicName}`;
                const sanitizedTopic = topicName.replace(/^(Day|Week)\s*\d+[:\s-]*/i, '').trim();

                return {
                    id: crypto.randomUUID(),
                    planId: planId,
                    title: `Day ${index + 1}: ${sanitizedTopic}`,
                    description: description,
                    durationMinutes: dailyGoalMins,
                    dueDate: date.toISOString().split('T')[0],
                    status: 'Not Started',
                    tags: [resolvedSubject, 'AI Generated', `lang:${contentLanguage}`],
                    type: 'reading',
                    color: 'text-primary',
                    bgColor: 'bg-primary/10',
                    subtitle: sanitizedTopic,
                    priority: 'Medium',
                    updatedAt: new Date().toISOString(),
                    language: contentLanguage
                };
            });

            await addPlanWithTasks(newPlan, newTasks);
            showToast("Plan generated successfully!", "success");
            triggerHaptic('success'); // U3: Tactile feedback

            // Background high-quality image generation (detached from CreatePlan unmount abort so navigation to PlanDetails doesn't cancel it)
            generatePlanCoverImage(
                {
                    planId,
                    title: planTitle,
                    subject: resolvedSubject,
                    category: resolvedSubject,
                    description: parsedData.description,
                    difficulty,
                    topics: newTasks.slice(0, 6).map(t => t.subtitle || t.title),
                }
            ).then(imageUrl => {
                if (imageUrl) updatePlan(planId, { coverImage: imageUrl });
            }).catch(err => {
                if (err?.message !== "AbortError") {
                    console.error("Failed to generate high-quality cover:", err);
                }
            });

            setTimeout(() => navigate('/plan-details', { state: { planId } }), 100);
        } catch (e: any) {
            if (e.message === "AbortError") {
                console.log("Plan generation aborted.");
                return;
            }
            console.error("Plan Generation Failed:", e);

            if (e.message === "API_KEY_EXPIRED") {
                showToast("Your AI API Key has expired. Please update it in your settings or Netlify environment.", "error");
            } else {
                showToast(e?.message || "We lost connection for a moment. Let's reconnect.", "error");
            }
        } finally {
            setIsLoading(false);
            abortControllerRef.current = null;
        }
    };

    const handleClose = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        navigate('/dashboard');
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-end md:items-center justify-center backdrop-blur-sm p-0 md:p-4" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="bg-background-light dark:bg-background-dark w-full max-w-md rounded-t-2xl md:rounded-2xl max-h-[90vh] overflow-y-auto animate-slide-up shadow-2xl">

                <div className="w-full flex justify-center pt-3 pb-1 md:hidden" aria-hidden="true">
                    <div className="w-12 h-1.5 bg-gray-300 dark:bg-gray-600 rounded-full"></div>
                </div>

                <div className="relative px-6 py-5 flex items-center justify-between border-b border-border-light dark:border-border-dark">
                    <h2 id="modal-title" className="font-bold text-xl text-text-primary-light dark:text-text-primary-dark">AI Plan Generator</h2>
                    <button 
                        onClick={handleClose} 
                        className="text-text-secondary-light hover:text-primary transition-colors p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
                        aria-label="Close generator"
                    >
                        <Icon name="close" />
                    </button>
                </div>

                <div className="p-6 pb-8">
                    <div className="space-y-5">
                        <div className="bg-purple-500/5 rounded-xl p-4 border border-purple-500/10 flex items-center gap-4">
                            <div className="h-12 w-12 rounded-full bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
                                <Icon name="auto_awesome" className="text-2xl" />
                            </div>
                            <div className="flex-1">
                                <h3 className="font-bold text-sm text-text-primary-light dark:text-text-primary-dark">AI Intelligence</h3>
                                <p className="text-xs text-text-secondary-light">Describe your goal and let AI handle the heavy lifting.</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                onClick={() => navigate('/templates')}
                                className="w-full py-3 bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-xl flex items-center gap-3 px-4 hover:border-primary/50 transition-all group"
                            >
                                <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                                    <Icon name="dashboard_customize" />
                                </div>
                                <div className="text-left">
                                    <div className="text-xs font-bold text-text-primary-light dark:text-text-primary-dark">Browse Templates</div>
                                    <div className="text-[10px] text-text-secondary-light">Proven learning paths</div>
                                </div>
                            </button>

                            <button
                                onClick={() => navigate('/rooms')}
                                className="w-full py-3 bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-xl flex items-center gap-3 px-4 hover:border-primary/50 transition-all group"
                            >
                                <div className="h-10 w-10 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center group-hover:scale-110 transition-transform">
                                    <Icon name="hub" />
                                </div>
                                <div className="text-left">
                                    <div className="text-xs font-bold text-text-primary-light dark:text-text-primary-dark">Study Rooms</div>
                                    <div className="text-[10px] text-text-secondary-light">Learn with others</div>
                                </div>
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label htmlFor="prompt-input" className="text-xs font-bold text-text-secondary-light uppercase tracking-widest block mb-2 px-1">What do you want to learn?</label>
                                <textarea
                                    id="prompt-input"
                                    value={prompt}
                                    onChange={(e) => setPrompt(e.target.value)}
                                    placeholder="e.g., 'Learn Flutter for mobile app development from scratch'"
                                    maxLength={1000}
                                    aria-describedby="prompt-tip"
                                    className="w-full p-4 h-32 rounded-xl bg-gray-50 dark:bg-surface-dark border border-border-light dark:border-border-dark outline-none focus:ring-2 focus:ring-purple-500/30 transition-all resize-none font-medium"
                                ></textarea>
                                <div className="flex justify-between mt-1 px-1">
                                    <p id="prompt-tip" className="text-[10px] text-text-secondary-light">Be specific about your current skill level.</p>
                                    <p className={`text-[10px] font-bold ${prompt.length > 900 ? 'text-red-500' : 'text-text-secondary-light'}`}>
                                        {prompt.length}/1000
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="duration-input" className="text-xs font-bold text-text-secondary-light uppercase tracking-widest block mb-2 px-1">Plan Length (Days)</label>
                                    <input
                                        id="duration-input"
                                        type="number"
                                        value={isNaN(aiDuration) ? '' : aiDuration}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setAiDuration(val > 100 ? 100 : (val < 1 ? 1 : val));
                                        }}
                                        min={1}
                                        max={100}
                                        className="w-full p-3.5 rounded-xl bg-gray-50 dark:bg-surface-dark border border-border-light dark:border-border-dark outline-none focus:ring-2 focus:ring-purple-500/30 transition-all font-medium"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="goal-input" className="text-xs font-bold text-text-secondary-light uppercase tracking-widest block mb-2 px-1">Mins / Day</label>
                                    <input
                                        id="goal-input"
                                        type="number"
                                        value={isNaN(dailyGoalMins) ? '' : dailyGoalMins}
                                        onChange={e => {
                                            const val = parseInt(e.target.value);
                                            setDailyGoalMins(val > 480 ? 480 : (val < 5 ? 5 : val));
                                        }}
                                        min={5}
                                        max={480}
                                        className="w-full p-3.5 rounded-xl bg-gray-50 dark:bg-surface-dark border border-border-light dark:border-border-dark outline-none focus:ring-2 focus:ring-purple-500/30 transition-all font-medium"
                                    />
                                </div>
                            </div>

                                <div role="group" aria-labelledby="difficulty-label">
                                <label id="difficulty-label" className="text-xs font-bold text-text-secondary-light uppercase tracking-widest block mb-2 px-1">Difficulty Level</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {(['Beginner', 'Intermediate', 'Advanced'] as const).map((level) => (
                                        <button
                                            key={level}
                                            onClick={() => setDifficulty(level)}
                                            aria-pressed={difficulty === level}
                                            className={`py-3 rounded-xl font-bold text-xs transition-all border ${difficulty === level
                                                ? 'bg-purple-500 text-white border-purple-500 shadow-lg shadow-purple-500/20'
                                                : 'bg-gray-50 dark:bg-surface-dark text-text-secondary-light border-border-light dark:border-border-dark hover:bg-gray-100 dark:hover:bg-white/5'
                                                }`}
                                        >
                                            {level}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-col gap-3 p-4 bg-indigo-500/5 rounded-xl border border-indigo-500/10">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="h-10 w-10 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                                            <Icon name="groups" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-bold text-text-primary-light dark:text-text-primary-dark">Team Plan</p>
                                            <p className="text-[10px] text-text-secondary-light uppercase tracking-tight font-black">Enable collaborative learning</p>
                                        </div>
                                    </div>
                                    <button 
                                        onClick={() => { setIsTeamPlan(!isTeamPlan); triggerHaptic('light'); }}
                                        className={`w-12 h-6 rounded-full relative transition-all ${isTeamPlan ? 'bg-indigo-600' : 'bg-gray-300'}`}
                                    >
                                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isTeamPlan ? 'left-7' : 'left-1'}`} />
                                    </button>
                                </div>
                                {isTeamPlan && (
                                    <div className="animate-fade-in mt-2 relative">
                                        <label className="text-xs font-bold text-indigo-500 uppercase tracking-widest block mb-2 px-1">Invite Peers</label>
                                        
                                        <div className="flex flex-wrap gap-2 mb-2">
                                            {teamInvites.map(u => (
                                                <div key={u.id} className="bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 animate-scale-in">
                                                    {u.name}
                                                    <button onClick={() => setTeamInvites(prev => prev.filter(x => x.id !== u.id))} className="hover:text-indigo-900 dark:hover:text-white transition-colors">
                                                        <Icon name="close" className="text-[14px]" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="relative">
                                            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-500/50 text-sm" />
                                            <input
                                                type="text"
                                                value={inviteQuery}
                                                onChange={e => setInviteQuery(e.target.value)}
                                                placeholder="Search by name or email..."
                                                className="w-full pl-9 pr-3 py-3 rounded-xl bg-white dark:bg-surface-dark border border-indigo-500/30 outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium text-sm"
                                            />
                                            {isSearching && (
                                                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                                    <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin"></div>
                                                </div>
                                            )}
                                            
                                            {searchResults.length > 0 && (
                                                <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-xl shadow-xl z-50 overflow-hidden max-h-48 overflow-y-auto animate-fade-in">
                                                    {searchResults.map(u => (
                                                        <button
                                                            key={u.id}
                                                            onClick={() => {
                                                                if (!teamInvites.find(x => x.id === u.id)) {
                                                                    setTeamInvites(prev => [...prev, u]);
                                                                }
                                                                setInviteQuery('');
                                                                setSearchResults([]);
                                                            }}
                                                            className="w-full text-left px-4 py-3 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-3 transition-colors"
                                                        >
                                                            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                                                                {u.name.charAt(0).toUpperCase()}
                                                            </div>
                                                            <div className="overflow-hidden">
                                                                <p className="font-bold text-sm text-text-primary-light dark:text-text-primary-dark truncate">{u.name}</p>
                                                                <p className="text-[10px] text-text-secondary-light truncate">{u.email}</p>
                                                            </div>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <button
                            onClick={handleGenerate}
                            disabled={isLoading}
                            className="w-full py-4 bg-purple-500 text-white font-bold rounded-xl hover:bg-purple-600 transition-all shadow-lg shadow-purple-500/20 hover:scale-[1.02] active:scale-95 mt-2 flex items-center justify-center gap-2 disabled:opacity-70"
                            aria-busy={isLoading}
                        >
                            {isLoading ? (
                                <div className="flex items-center gap-2">
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                    <span>Engineering Your Path...</span>
                                </div>
                            ) : (
                                <>
                                    <Icon name="auto_awesome" /> Generate AI Plan
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Active Plan Constraint Modal */}
            <ActivePlanModal 
                isOpen={showActivePlanModal}
                onClose={() => setShowActivePlanModal(false)}
                activePlan={activePlan!}
            />

            {/* Rate Limit Modal */}
            <PlanRateLimitModal 
                isOpen={showRateLimitModal}
                onClose={() => setShowRateLimitModal(false)}
                cooldownText={rateLimitCooldown}
            />
        </div>
    );
};

export default CreatePlan;
