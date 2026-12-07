import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import Icon from '../../components/ui/Icon';
import Skeleton, { PlanCardSkeleton } from '../../components/ui/Skeleton';
import { generateStudyNudges, sendSmartReminder, type StudyNudge } from '../../services/api/smartReminderService';
import { useConnection } from '../../contexts/ConnectionContext';
import ConceptCollisionWidget from '../ai/ConceptCollisionWidget';
import { getWarmUpQuestions } from '../../services/api/mistakeMuseumService';
import { discoverMentors } from '../../services/api/dataService';
import { User } from '../../types/index';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { createFallbackSVG } from '../../utils/createFallbackImage';
import { productAnnouncementService } from '../../services/api/productAnnouncementService';

const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const { plans, tasks, recentActivity, notifications, addNotification, clearAllActivity, isLoading } = useData();
    const { user } = useAuth();

    const today = useMemo(() => new Date(), []);
    const [currentViewDate, setCurrentViewDate] = useState(new Date());
    const [showWelcome, setShowWelcome] = useState(true);
    const [dismissedNudges, setDismissedNudges] = useState<Set<string>>(new Set());

    const activePlans = useMemo(() => 
        (plans || []).filter(p => p.status === 'active'),
    [plans]);

    // Smart Study Reminders
    const studyNudges = useMemo(() => {
        if (isLoading || plans.length === 0) return [];
        return generateStudyNudges(plans, tasks, user?.preferences, user?.stats);
    }, [plans, tasks, isLoading, user?.preferences, user?.stats]);

    useEffect(() => {
        if (studyNudges.length > 0) {
            sendSmartReminder(studyNudges);
        }
    }, [studyNudges]);

    const visibleNudges = useMemo(() =>
        studyNudges.filter(n => !dismissedNudges.has(n.id)),
    [studyNudges, dismissedNudges]);

    const [warmUpQuestions, setWarmUpQuestions] = useState<any[]>([]);
    const [mentors, setMentors] = useState<User[]>([]);

    useEffect(() => {
        if (user?.id) {
            setWarmUpQuestions(getWarmUpQuestions(3));
        }
    }, [user?.id]);

    useEffect(() => {
        if (user?.id && user?.weakSubjects && user.weakSubjects.length > 0) {
            discoverMentors(user.id, user.weakSubjects).then(setMentors);
        }
    }, [user?.id, user?.weakSubjects]);

    const activeLearningNudges = useMemo(() => 
        visibleNudges.filter(n => n.type === 'no_progress_today' || n.type === 'streak_at_risk'),
    [visibleNudges]);

    const currentYear = currentViewDate.getFullYear();
    const currentMonthIdx = currentViewDate.getMonth();
    const currentMonthName = currentViewDate.toLocaleString('default', { month: 'long' });

    const daysInMonth = new Date(currentYear, currentMonthIdx + 1, 0).getDate();
    const firstDayOfMonth = new Date(currentYear, currentMonthIdx, 1).getDay();

    const [selectedDay, setSelectedDay] = useState<number>(today.getDate());
    const [unreadUpdatesCount, setUnreadUpdatesCount] = useState<number>(0);

    useEffect(() => {
        if (!user?.id) return;
        let active = true;
        productAnnouncementService
            .getPublishedInAppAnnouncements(user.id)
            .then((items) => {
                if (active) setUnreadUpdatesCount(items.filter((i) => !i.is_read).length);
            })
            .catch(() => {});
        return () => { active = false; };
    }, [user?.id]);

    const hasUnreadNotifications = useMemo(() => 
        (notifications || []).some(n => !n.read) || unreadUpdatesCount > 0,
    [notifications, unreadUpdatesCount]);

    const unreadCount = useMemo(() => 
        (notifications || []).filter(n => !n.read).length + unreadUpdatesCount,
    [notifications, unreadUpdatesCount]);

    const greeting = useMemo(() => {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 12) return 'Good Morning';
        if (hour >= 12 && hour < 17) return 'Good Afternoon';
        return 'Good Evening';
    }, []);

    const handlePrevMonth = useCallback(() => {
        setCurrentViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
        setSelectedDay(1);
    }, []);

    const handleNextMonth = useCallback(() => {
        setCurrentViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
        setSelectedDay(1);
    }, []);

    const currentEvents = useMemo(() => {
        const targetDatePrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`;
        const targetDayStr = String(selectedDay).padStart(2, '0');
        const targetDate = `${targetDatePrefix}-${targetDayStr}`;
        return (tasks || []).filter(t => t.dueDate === targetDate);
    }, [tasks, currentYear, currentMonthIdx, selectedDay]);

    const isNewUser = plans.length === 0 && !isLoading;

    const dayHasEvents = useCallback((day: number) => {
        const targetDatePrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`;
        const targetDayStr = String(day).padStart(2, '0');
        const targetDate = `${targetDatePrefix}-${targetDayStr}`;
        return (tasks || []).some(t => t.dueDate === targetDate);
    }, [tasks, currentYear, currentMonthIdx]);

    const firstName = (user && user.name) ? user.name.split(' ')[0] : 'Learner';
    const firstInitial = (user && user.email) ? user.email.charAt(0).toUpperCase() : ((user && user.name) ? user.name.charAt(0).toUpperCase() : 'L');

    if (isLoading) {
        return (
            <div className="p-8 space-y-10">
                <div className="flex justify-between items-center">
                   <div className="flex gap-4">
                       <Skeleton variant="circle" className="h-14 w-14" />
                       <div className="space-y-2">
                           <Skeleton variant="text" className="w-32 h-6" />
                           <Skeleton variant="text" className="w-48 h-4" />
                       </div>
                   </div>
                   <Skeleton variant="circle" className="h-12 w-12" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <Skeleton className="h-64 w-full rounded-2xl" />
                    <Skeleton className="h-64 w-full rounded-2xl" />
                </div>
            </div>
        );
    }

    return (
        <div className="pb-24 pt-8">
            <div className="w-full px-4 sm:px-6 space-y-10">
                <motion.header 
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-row justify-between items-start md:items-end gap-4 w-full"
                >
                    <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                            <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                                <span className="status-dot-outer" />
                                <span className="status-dot-inner w-2.5 h-2.5" />
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-stone-500 dark:text-zinc-400">Student Dashboard</span>
                        </div>
                        <h1 className="text-2xl sm:text-3xl md:text-[2.25rem] font-bold tracking-tight text-stone-900 dark:text-white leading-tight">
                            {greeting}, <span className="text-primary">{firstName}</span>.
                        </h1>
                        <p className="text-xs sm:text-sm font-medium text-stone-500 dark:text-zinc-400 leading-relaxed mt-1">
                            {activePlans.length === 1 
                                ? '1 active learning plan in progress.' 
                                : `${activePlans.length} active learning plans in progress.`}
                        </p>
                    </div>
                    
                    <div className="flex items-center gap-2.5 shrink-0 pt-5 md:pt-0">
                        <ThemeToggle 
                            variant="icon"
                            className="w-10 h-10 md:w-11 md:h-11 rounded-xl glass-card flex items-center justify-center text-stone-600 dark:text-stone-300 relative border border-border-light dark:border-border-dark"
                        />
                        <motion.button 
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => navigate('/notifications')}
                            className="w-10 h-10 md:w-11 md:h-11 rounded-xl glass-card flex items-center justify-center text-stone-600 dark:text-stone-300 relative border border-border-light dark:border-border-dark"
                        >
                            <Icon name="notifications" className="text-lg md:text-xl" />
                            {unreadCount > 0 && (
                                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-red-500 rounded-full border border-white dark:border-stone-950 flex items-center justify-center text-[9px] font-black text-white">
                                    {unreadCount}
                                </span>
                            )}
                        </motion.button>
                        
                        <motion.button 
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => navigate('/profile')}
                            className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-primary text-white flex items-center justify-center shadow-md shadow-primary/20 overflow-hidden relative"
                        >
                            <span className="text-base font-bold relative z-10">{firstInitial}</span>
                        </motion.button>
                    </div>
                </motion.header>

                {/* Main Dashboard Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-10 gap-8">
                    {/* Primary Focus Area */}
                    <div className="lg:col-span-7 space-y-10">
                        {/* Active Plans Spatial Carousel */}
                        <section>
                            <div className="flex items-center justify-between mb-6">
                                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-stone-500">Learning Pathways</h2>
                                <button onClick={() => navigate('/diary')} className="text-[10px] font-bold uppercase text-primary hover:tracking-widest transition-all">Expand View</button>
                            </div>
                            
                            {activePlans.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                    {activePlans.slice(0, 4).map((plan, index) => (
                                        <PlanCard key={plan.id} plan={plan} index={index} navigate={navigate} />
                                    ))}
                                </div>
                            ) : (
                                <motion.div 
                                    whileHover={{ y: -4 }}
                                    onClick={() => navigate('/create-plan')}
                                    className="glass-card rounded-2xl p-12 border-dashed border-2 border-stone-200 dark:border-stone-800 flex flex-col items-center text-center cursor-pointer group"
                                >
                                    <div className="w-16 h-16 rounded-3xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 group-hover:rotate-6 transition-all duration-500 shadow-lg shadow-primary/5">
                                        <Icon name="auto_awesome" className="text-3xl text-primary" />
                                    </div>
                                    <h3 className="text-lg font-bold tracking-tight mb-2">Initiate First Plan</h3>
                                    <p className="text-sm text-stone-500 dark:text-stone-400 font-medium max-w-xs mb-8">Let the AI engine construct a personalized learning trajectory for your goals.</p>
                                    <div className="px-8 py-3 bg-primary text-white rounded-2xl font-bold text-xs uppercase tracking-widest shadow-xl shadow-primary/20">Generate Plan</div>
                                </motion.div>
                            )}
                        </section>

                        <ConceptCollisionWidget />
                    </div>

                    {/* Secondary Context Area */}
                    <div className="lg:col-span-3 space-y-10">
                        {/* Mistake Museum Warmup */}
                        {warmUpQuestions.length > 0 && (
                            <motion.section 
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                className="glass-card rounded-2xl p-8 border border-red-500/10 relative overflow-hidden group"
                            >
                                <div className="absolute -right-8 -top-8 w-32 h-32 bg-red-500/5 rounded-full blur-3xl" />
                                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-red-500 mb-4 flex items-center gap-2">
                                    <Icon name="history_edu" className="text-sm" />
                                    Review Mistakes
                                </h3>
                                <p className="text-sm font-medium text-stone-600 dark:text-stone-300 mb-6 leading-relaxed">
                                    Review <span className="text-red-500 font-bold">{warmUpQuestions.length} past mistakes</span> to strengthen your understanding.
                                </p>
                                <button 
                                    onClick={() => navigate('/learning-workspace', { state: { warmUpMode: true } })}
                                    className="w-full py-3.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-bold text-[10px] uppercase tracking-widest shadow-md shadow-red-500/20 active:scale-95 transition-all"
                                >
                                    Start Review
                                </button>
                            </motion.section>
                        )}

                        {/* Calendar / Schedule Module */}
                        <ScheduleSection
                            currentMonthName={currentMonthName}
                            currentYear={currentYear}
                            handlePrevMonth={handlePrevMonth}
                            handleNextMonth={handleNextMonth}
                            firstDayOfMonth={firstDayOfMonth}
                            daysInMonth={daysInMonth}
                            today={today}
                            currentMonthIdx={currentMonthIdx}
                            selectedDay={selectedDay}
                            setSelectedDay={setSelectedDay}
                            dayHasEvents={dayHasEvents}
                            currentEvents={currentEvents}
                            navigate={navigate}
                        />

                        {/* Activity Pulse */}
                        <ActivitySection
                            recentActivity={recentActivity}
                            clearAllActivity={clearAllActivity}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- PREMIUM SUB-COMPONENTS ---

const PlanCard = React.memo(({ plan, index, navigate }: any) => (
    <motion.button
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: index * 0.1 }}
        onClick={() => navigate('/plan-details', { state: { planId: plan.id } })}
        className="glass-card rounded-[2rem] p-7 text-left border border-stone-200/60 dark:border-white/10 shadow-xl group relative overflow-hidden transition-all duration-300 hover:shadow-2xl hover:shadow-primary/5 hover:-translate-y-1.5"
    >
        <div className="absolute top-0 right-0 p-7 opacity-0 group-hover:opacity-10 transition-opacity duration-300">
            <Icon name="rocket_launch" className="text-6xl" />
        </div>
        
        <div className="flex items-start gap-5 mb-5">
            <div className="w-20 h-20 rounded-[1.25rem] overflow-hidden bg-stone-100 dark:bg-stone-800 shadow-inner">
                <img
                    src={plan.coverImage || createFallbackSVG(plan.title, plan.subject)}
                    alt=""
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                    onError={(e) => { (e.target as HTMLImageElement).src = createFallbackSVG(plan.title, plan.subject); }}
                />
            </div>
            <div className="flex-1 min-w-0">
                <h4 className="text-sm sm:text-base font-bold tracking-tight text-stone-800 dark:text-white leading-tight group-hover:text-primary transition-colors duration-300">{plan.title}</h4>
                <div className="flex items-center gap-2 mt-2">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">{plan.difficulty || 'Cognitive'}</span>
                    <div className="w-1 h-1 rounded-full bg-stone-300 dark:bg-stone-700" />
                    <span className="text-[9px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">{plan.totalDays} Stages</span>
                </div>
            </div>
        </div>

        <div className="space-y-3">
            <div className="flex justify-between items-end">
                <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500 dark:text-zinc-400">Progress</span>
                <span className="text-base sm:text-lg font-bold tracking-tight tabular-nums">{Math.round(plan.progress)}%</span>
            </div>
            <div className="h-2.5 w-full bg-stone-100 dark:bg-zinc-800 rounded-full p-0.5 border border-stone-200/50 dark:border-zinc-700/50 overflow-hidden">
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${plan.progress}%` }}
                    className="h-full bg-primary rounded-full relative"
                    transition={{ duration: 1.2, ease: "easeOut" }}
                />
            </div>
        </div>
    </motion.button>
));

const ScheduleSection = React.memo(({
    currentMonthName, currentYear, handlePrevMonth, handleNextMonth,
    firstDayOfMonth, daysInMonth, today, currentMonthIdx,
    selectedDay, setSelectedDay, dayHasEvents, currentEvents,
    navigate
}: any) => {
    return (
        <section className="glass-card rounded-2xl p-6 shadow-xl border border-border-light dark:border-border-dark">
            <div className="flex items-center justify-between mb-5">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-500 dark:text-zinc-400">Schedule</h3>
                <div className="flex gap-2">
                    <button onClick={handlePrevMonth} className="w-8 h-8 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center transition-colors">
                        <Icon name="chevron_left" className="text-sm" />
                    </button>
                    <button onClick={handleNextMonth} className="w-8 h-8 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center transition-colors">
                        <Icon name="chevron_right" className="text-sm" />
                    </button>
                </div>
            </div>

            <div className="text-center mb-5">
                <p className="text-xs sm:text-sm font-bold uppercase tracking-widest text-stone-700 dark:text-stone-300">{currentMonthName} {currentYear}</p>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-5">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                    <span key={`${d}-${i}`} className="text-[9px] font-bold text-stone-400 text-center py-2">{d}</span>
                ))}
                {Array.from({ length: firstDayOfMonth }).map((_, i) => (
                    <div key={`empty-${i}`} className="aspect-square" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day = i + 1;
                    const isToday = day === today.getDate() && currentMonthIdx === today.getMonth() && currentYear === today.getFullYear();
                    const isSelected = day === selectedDay;
                    const hasEvent = dayHasEvents(day);

                    return (
                        <button
                            key={i}
                            onClick={() => setSelectedDay(day)}
                            className="aspect-square flex items-center justify-center relative group"
                        >
                            <div className={`
                                w-8 h-8 flex items-center justify-center rounded-xl text-xs transition-all duration-300
                                ${isSelected ? 'bg-primary text-white shadow-xl shadow-primary/30 scale-105 font-bold' : 
                                  isToday ? 'bg-primary/10 text-primary font-bold ring-1 ring-primary/30' : 
                                  'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'}
                            `}>
                                {day}
                            </div>
                            {hasEvent && !isSelected && (
                                <div className="absolute bottom-1 w-1 h-1 bg-primary rounded-full" />
                            )}
                        </button>
                    )
                })}
            </div>

            <div className="space-y-4">
                <AnimatePresence mode="wait">
                    {currentEvents.length > 0 ? (
                        <motion.div 
                            key={`events-${selectedDay}`}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="space-y-3"
                        >
                             {currentEvents.map((event: any) => (
                                <button 
                                    key={event.id} 
                                    onClick={() => navigate('/edit-task', { state: { taskId: event.id } })} 
                                    className="w-full text-left py-3 px-4 bg-stone-50 dark:bg-stone-800/50 rounded-2xl flex items-center gap-3.5 group hover:bg-white dark:hover:bg-stone-800 transition-all border border-transparent hover:border-stone-200 dark:hover:border-stone-700"
                                >
                                    <div className={`w-1.5 h-6 rounded-full ${event.priority === 'High' ? 'bg-red-500' : 'bg-primary'}`} />
                                    <div className="flex-1 min-w-0">
                                        <h5 className="text-[13px] font-semibold tracking-tight text-stone-800 dark:text-stone-200 truncate">{event.title}</h5>
                                        <p className="text-[8px] font-bold text-stone-400 dark:text-stone-500 uppercase tracking-widest mt-0.5">{event.status}</p>
                                    </div>
                                    <Icon name="chevron_right" className="text-stone-300 group-hover:text-primary transition-colors text-xs" />
                                </button>
                            ))}
                        </motion.div>
                    ) : (
                        <motion.div 
                            key="no-events"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="text-center py-6"
                        >
                            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">No tasks scheduled</p>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </section>
    );
});

const ActivitySection = React.memo(({ recentActivity, clearAllActivity }: any) => (
    <section className="glass-card rounded-2xl p-6 shadow-xl border border-border-light dark:border-border-dark">
        <div className="flex items-center justify-between mb-5">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-500 dark:text-zinc-400">Recent Activity</h3>
            {(recentActivity || []).length > 0 && (
                <button onClick={clearAllActivity} className="text-[9px] font-bold uppercase tracking-widest text-primary opacity-70 hover:opacity-100 transition-opacity">Clear History</button>
            )}
        </div>
        
        <div className="space-y-4 font-medium">
            {(recentActivity || []).length > 0 ? (
                recentActivity.slice(0, 5).map((item: any, idx: number) => (
                    <div key={idx} className="flex gap-4 items-start">
                        <div className={`w-10 h-10 rounded-xl ${item.bg} flex items-center justify-center ${item.color} shadow-sm shrink-0`}>
                            <Icon name={item.icon} className="text-lg" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <h5 className="text-xs font-semibold tracking-tight text-stone-800 dark:text-stone-200">{item.title}</h5>
                            <p className="text-[9px] font-bold text-stone-400 uppercase tracking-widest mt-0.5">{item.time}</p>
                        </div>
                    </div>
                ))
            ) : (
                <div className="text-center py-8">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 opacity-60">No recent activity</p>
                </div>
            )}
        </div>
    </section>
));

export default Dashboard;