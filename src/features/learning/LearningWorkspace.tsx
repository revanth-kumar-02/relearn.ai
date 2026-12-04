import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useData } from '../../contexts/DataContext';
import { progressionService } from '../../services/api/progressionService';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { adminService } from '../../services/api/adminService';
import { generateLessonContent } from '../../services/ai/learningWorkspaceService';
import { safeParseAIResponse } from '../../utils/aiUtils';
import { extractTextFromPDF, validatePDFFile } from '../../services/api/documentService';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle,
  Download,
  FileText,
  Play,
  Save,
  Timer,
  Video,
  Upload,
  X,
  FileUp,
  AlertTriangle,
  Sparkles,
  Loader2,
  Lightbulb,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { getContentLanguageLabel } from '../../services/api/youtubeService';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { normalizeMarkdown, markdownTableComponents } from '../../utils/markdownUtils';
import StudyTimer from './StudyTimer';
import VideoResources from './VideoResources';
import QuizModule from './QuizModule';
import FlashcardModule from './FlashcardModule';
import CheatSheetModule from './CheatSheetModule';
import { Rocket } from 'lucide-react';
import Skeleton from '../../components/ui/Skeleton';


const LearningWorkspace: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { 
    tasks, plans, updateTask, addActivity, contentLanguage, videoLanguage,
    processGamificationReward, addNotification, 
    startAnalyticsSession, endAnalyticsSession, trackAnalyticsEvent 
  } = useData();
  const { showToast } = useToast();

  const queryParams = new URLSearchParams(location.search);
  const taskId = location.state?.taskId || queryParams.get('taskId') || sessionStorage.getItem('relearn_active_task_id');
  const task = tasks.find(t => t.id === taskId);
  const plan = plans.find(p => p.id === task?.planId);

  // Compute all tasks for this plan sorted sequentially
  const planTasks = React.useMemo(() => {
    if (!plan) return [];
    return tasks.filter(t => t.planId === plan.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [tasks, plan]);

  const currentTaskIndex = planTasks.findIndex(t => t.id === taskId);
  const prevTask = currentTaskIndex > 0 ? planTasks[currentTaskIndex - 1] : null;
  const nextTask = currentTaskIndex >= 0 && currentTaskIndex < planTasks.length - 1 ? planTasks[currentTaskIndex + 1] : null;

  // Track task language vs user preferred text language
  const taskLangCode = task?.language || task?.tags?.find(t => t.startsWith('lang:'))?.replace('lang:', '') || 'en';
  const taskLangLabel = getContentLanguageLabel(taskLangCode);
  const userPreferredLangLabel = getContentLanguageLabel(contentLanguage);
  const isLanguageMismatch = Boolean(task?.aiExplanation && taskLangCode !== contentLanguage);
  const [isRegeneratingLang, setIsRegeneratingLang] = useState(false);

  useEffect(() => {
    if (taskId) {
      sessionStorage.setItem('relearn_active_task_id', taskId);
    }
  }, [taskId]);

  const [isLoading, setIsLoading] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [notes, setNotes] = useState(task?.notes || '');
  const [isSaving, setIsSaving] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  // ... (rest of states) ...

  // ── PDF Upload State ──
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfContent, setPdfContent] = useState<string>('');
  const [pdfError, setPdfError] = useState<string>('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isPdfProcessing, setIsPdfProcessing] = useState(false);
  const [showPdfPanel, setShowPdfPanel] = useState(false);
  const [timeLeft, setTimeLeft] = useState(10);
  const [isDragging, setIsDragging] = useState(false);
  const [lessonMode, setLessonMode] = useState<'standard' | 'socratic' | 'story'>('standard');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const notesTimeout = useRef<any>(null);
  const sessionStartRef = useRef<number>(0);
  const activeTaskIdRef = useRef<string | null>(taskId);
  const inFlightTaskIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeTaskIdRef.current = taskId;
  }, [taskId]);

  // Reset per-day transient UI state whenever the selected task changes
  useEffect(() => {
    if (notesTimeout.current) {
      clearTimeout(notesTimeout.current);
      notesTimeout.current = null;
    }
    setNotes(task?.notes || '');
    setGenerationError(null);
    setPdfFile(null);
    setPdfContent('');
    setPdfError('');
    setShowPdfPanel(false);
    setTimeLeft(10);
    setIsLoading(!task?.aiExplanation && Boolean(taskId && task));
  }, [taskId]);

  useEffect(() => {
    if (taskId && task) {
        sessionStartRef.current = startAnalyticsSession(taskId);
        
        // Log "Viewed Learning Workspace" activity
        addActivity({
          id: crypto.randomUUID(),
          title: `Viewed Learning Workspace: ${task.title}`,
          time: new Date().toISOString(),
          icon: 'visibility',
          color: 'text-blue-500',
          bg: 'bg-blue-500/10'
        });

        // Update user presence
        if (user?.id) {
          adminService.updatePresence(user.id);
        }
    }
    return () => {
        if (taskId && sessionStartRef.current) {
            endAnalyticsSession(taskId, sessionStartRef.current);
        }
    };
  }, [taskId, task, user?.id]);

  // Countdown timer for auto-generation
  useEffect(() => {
    let timer: any;
    
    if (showPdfPanel && !pdfFile && !isLoading && !task?.aiExplanation && !isPdfProcessing && !generationError) {
      if (timeLeft <= 0) {
        handleSkipPdf();
      } else {
        timer = setInterval(() => {
          setTimeLeft(prev => prev - 1);
        }, 1000);
      }
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [timeLeft, showPdfPanel, pdfFile, isLoading, !!task?.aiExplanation, isPdfProcessing, generationError]);

  useEffect(() => {
    if (!taskId || !task) {
      navigate('/dashboard');
      return;
    }

    // Reuse existing generated content without triggering an LLM request
    if (task.aiExplanation) {
      if (activeTaskIdRef.current === task.id) {
        setIsLoading(false);
        setGenerationError(null);
      }
      return;
    }

    // Avoid duplicate in-flight requests for the same day
    if (inFlightTaskIdsRef.current.has(task.id)) {
      setIsLoading(true);
      return;
    }

    const targetTask = task;
    const targetPlanTitle = plan?.title || 'General Study';
    inFlightTaskIdsRef.current.add(targetTask.id);
    setIsLoading(true);
    setGenerationError(null);

    generateLessonContent(
      targetTask.title,
      targetPlanTitle,
      getContentLanguageLabel(contentLanguage),
      pdfContent || undefined,
      {
        persona: user?.preferences?.aiPersona || 'Expert Tutor',
        explainStyle: user?.preferences?.learningStyle === 'Standard' ? undefined : user?.preferences?.learningStyle,
        mode: lessonMode
      }
    )
      .then((result) => {
        if (!result) throw new Error('No content returned for this lesson.');
        const data = safeParseAIResponse<any>(result);
        const existingTags = (targetTask.tags || []).filter(t => !t.startsWith('lang:'));
        updateTask(targetTask.id, {
          learningObjective: data.learningObjective,
          aiExplanation: data.aiExplanation,
          practiceActivities: data.practiceActivities,
          resources: data.resources,
          practiceQuestion: data.practiceQuestion,
          status: targetTask.status === 'Completed' ? 'Completed' : 'In Progress',
          language: contentLanguage,
          tags: [...existingTags, `lang:${contentLanguage}`]
        });
      })
      .catch((error: any) => {
        console.error('Failed to load day session:', error);
        if (activeTaskIdRef.current === targetTask.id) {
          const errMsg = error?.message || 'Unable to load this day’s lesson right now. Please try again.';
          setGenerationError(errMsg);
          showToast(errMsg, 'error');
        }
      })
      .finally(() => {
        inFlightTaskIdsRef.current.delete(targetTask.id);
        if (activeTaskIdRef.current === targetTask.id) {
          setIsLoading(false);
        }
      });
  }, [taskId, task?.id, task?.aiExplanation, plan?.title, navigate]);

  // ── PDF Handlers ──
  const processFile = async (file: File) => {
    setPdfError('');
    const validation = validatePDFFile(file);
    if (!validation.valid) {
      setPdfError("We couldn't read this document. Could you try a different PDF?");
      return;
    }

    setPdfFile(file);
    setIsPdfProcessing(true);

    try {
      const text = await extractTextFromPDF(file);
      setPdfContent(text);
    } catch (err: any) {
      setPdfError("We couldn't read this document. Could you try a different PDF?");
      setPdfFile(null);
    } finally {
      setIsPdfProcessing(false);
    }
  };

  const handlePdfSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type === 'application/pdf') {
      processFile(file);
    } else if (file) {
      setPdfError("Please upload a PDF file.");
    }
  };

  const fetchSession = useCallback(async (_isRetry = false) => {
    if (!task) return;
    const targetTask = task;
    if (inFlightTaskIdsRef.current.has(targetTask.id)) return;

    inFlightTaskIdsRef.current.add(targetTask.id);
    setIsLoading(true);
    setGenerationError(null);
    try {
      const result = await generateLessonContent(
        targetTask.title,
        plan?.title || 'General Study',
        getContentLanguageLabel(contentLanguage),
        pdfContent || undefined,
        {
          persona: user?.preferences?.aiPersona || 'Expert Tutor',
          explainStyle: user?.preferences?.learningStyle === 'Standard' ? undefined : user?.preferences?.learningStyle,
          mode: lessonMode
        }
      );
      if (!result) throw new Error("No content generated");
      const data = safeParseAIResponse<any>(result);

      const existingTags = (targetTask.tags || []).filter(t => !t.startsWith('lang:'));
      updateTask(targetTask.id, {
        learningObjective: data.learningObjective,
        aiExplanation: data.aiExplanation,
        practiceActivities: data.practiceActivities,
        resources: data.resources,
        practiceQuestion: data.practiceQuestion,
        status: targetTask.status === 'Completed' ? 'Completed' : 'In Progress',
        language: contentLanguage,
        tags: [...existingTags, `lang:${contentLanguage}`]
      });
    } catch (error: any) {
      console.error("Failed to fetch session data:", error);
      if (activeTaskIdRef.current === targetTask.id) {
        const errMsg = error?.message || 'We’re having trouble preparing your workspace right now. Let’s try again in a moment.';
        setGenerationError(errMsg);
        showToast(errMsg, 'error');
      }
    } finally {
      inFlightTaskIdsRef.current.delete(targetTask.id);
      if (activeTaskIdRef.current === targetTask.id) {
        setIsLoading(false);
      }
    }
  }, [task, plan, contentLanguage, pdfContent, user, lessonMode, updateTask, showToast]);

  const handleGenerateWithPdf = () => {
    setGenerationError(null);
    fetchSession();
  };

  const handleRegenerateInPreferredLanguage = async () => {
    if (!task) return;
    setIsRegeneratingLang(true);
    showToast(`Translating and updating lesson to ${userPreferredLangLabel}...`, 'info');
    try {
      const result = await generateLessonContent(
        task.title,
        plan?.title || 'General Study',
        userPreferredLangLabel,
        undefined,
        {
          persona: user?.preferences?.aiPersona || 'Expert Tutor',
          explainStyle: user?.preferences?.learningStyle === 'Standard' ? undefined : user?.preferences?.learningStyle,
          mode: lessonMode
        }
      );
      if (!result) throw new Error("No content generated");
      const data = safeParseAIResponse<any>(result);
      const existingTags = (task.tags || []).filter(t => !t.startsWith('lang:'));
      updateTask(task.id, {
        learningObjective: data.learningObjective,
        aiExplanation: data.aiExplanation,
        practiceActivities: data.practiceActivities,
        resources: data.resources,
        practiceQuestion: data.practiceQuestion,
        language: contentLanguage,
        tags: [...existingTags, `lang:${contentLanguage}`]
      });
      showToast(`Lesson regenerated in ${userPreferredLangLabel}!`, 'success');
    } catch (err: any) {
      console.error("Failed to regenerate lesson in preferred language:", err);
      showToast(`Could not regenerate lesson in ${userPreferredLangLabel}. Please try again.`, 'error');
    } finally {
      setIsRegeneratingLang(false);
    }
  };

  const handleSkipPdf = (manualTrigger = false) => {
    if (isLoading || task?.aiExplanation) return;
    
    setGenerationError(null);
    setShowPdfPanel(false);
    setIsLoading(true);
    
    if (manualTrigger) {
      trackAnalyticsEvent('manual_generation_skipped_pdf', { taskId: task?.id });
    }

    generateLessonContent(
      task!.title, 
      plan?.title || 'General Study', 
      getContentLanguageLabel(contentLanguage),
      undefined,
      {
        persona: user?.preferences?.aiPersona,
        explainStyle: user?.preferences?.learningStyle === 'Standard' ? undefined : user?.preferences?.learningStyle
      }
    )
      .then(result => {
        if (!result) throw new Error("No content generated");
        const data = safeParseAIResponse<any>(result);
        const existingTags = (task!.tags || []).filter(t => !t.startsWith('lang:'));
        updateTask(task!.id, {
          learningObjective: data.learningObjective,
          aiExplanation: data.aiExplanation,
          practiceActivities: data.practiceActivities,
          resources: data.resources,
          practiceQuestion: data.practiceQuestion,
          status: 'In Progress',
          language: contentLanguage,
          tags: [...existingTags, `lang:${contentLanguage}`]
        });
      })
      .catch(err => {
        console.error("Failed to fetch session data:", err);
        const errMsg = err?.message || 'We’re having trouble preparing your workspace right now. Let’s try again in a moment.';
        setGenerationError(errMsg);
        showToast(errMsg, 'error');
        setShowPdfPanel(true);
      })
      .finally(() => setIsLoading(false));
  };

  const clearPdf = () => {
    setPdfFile(null);
    setPdfContent('');
    setPdfError('');
    setGenerationError(null);
    setTimeLeft(10); // Reset timer when PDF is removed
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleNoteChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newNotes = e.target.value;
    setNotes(newNotes);

    if (notesTimeout.current) clearTimeout(notesTimeout.current);

    setIsSaving(true);
    notesTimeout.current = setTimeout(() => {
      updateTask(task!.id, { notes: newNotes });
      setIsSaving(false);
    }, 1000);
  };

  const handleMarkComplete = async () => {
    if (task) {
      updateTask(task.id, { status: 'Completed', completedAt: new Date().toISOString() });
      if (user) {
        const { completedMarathons } = await progressionService.handleTaskCompletion(user.id);
        if (completedMarathons && completedMarathons.length > 0) {
          completedMarathons.forEach(m => {
            showToast(`🏆 Marathon Completed: ${m.title}! +${m.xp_reward} XP rewarded`, "success");
          });
        }
      }
      addActivity({
        id: crypto.randomUUID(),
        title: `Completed session: ${task.title}`,
        time: "Just now",
        icon: "check_circle",
        color: "text-green-500",
        bg: "bg-green-500/10"
      });
      trackAnalyticsEvent('session_completed', { taskId: task.id, title: task.title });
      navigate(-1);
    }
  };

  const exportToCSV = () => {
    if (!task) return;
    const headers = ["Section", "Content"];
    const rows = [
      ["Topic", task.title],
      ["Plan", plan?.title || "General"],
      ["Learning Objective", task.learningObjective || ""],
      ["AI Explanation", task.aiExplanation || ""],
      ["Practice Activities", (task.practiceActivities || []).join("; ")],
      ["Practice Question", task.practiceQuestion || ""],
      ["User Notes", notes || ""]
    ];

    const csvContent = "\uFEFF" + [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${cell.toString().replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${task.title.replace(/\s+/g, '_')}_study_session.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    handleExportTracking();
  };

  const exportToDOC = () => {
    if (!task) return;
    
    const docStyles = `
      <style>
        body { font-family: 'Times New Roman', serif; line-height: 1.5; color: #000; padding: 1in; }
        h1 { color: #075985; font-size: 24pt; border-bottom: 2pt solid #075985; margin-bottom: 12pt; }
        h2 { color: #1e293b; font-size: 16pt; margin-top: 24pt; margin-bottom: 6pt; border-left: 5pt solid #0ea5e9; padding-left: 10pt; }
        .meta { color: #64748b; font-size: 10pt; margin-bottom: 20pt; border-bottom: 1pt solid #e2e8f0; padding-bottom: 5pt; }
        .objective { font-style: italic; background: #f0f9ff; padding: 12pt; border: 1pt solid #bae6fd; border-radius: 4pt; margin: 10pt 0; }
        .activity { margin: 8pt 0; padding-left: 20pt; }
        .notes { background: #fffcf0; padding: 15pt; border: 1pt solid #fef3c7; border-radius: 4pt; margin-top: 20pt; }
        p { margin-bottom: 10pt; }
        ul { margin-bottom: 15pt; }
      </style>
    `;

    const content = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><meta charset='utf-8'>${docStyles}</head>
      <body>
        <h1>${task.title}</h1>
        <div class="meta">
          <strong>Plan:</strong> ${plan?.title || 'General'}<br/>
          <strong>Date:</strong> ${new Date().toLocaleDateString()}<br/>
          <strong>Subject:</strong> ${plan?.subject || task.title}
        </div>
        
        <h2>Learning Objective</h2>
        <div class="objective">${task.learningObjective || 'N/A'}</div>
        
        <h2>Full Explanation</h2>
        <div>${(task.aiExplanation || 'N/A').replace(/\n/g, '<br/>')}</div>
        
        <h2>Practice Activities</h2>
        <ul>
          ${(task.practiceActivities || []).map(a => `<li>${a}</li>`).join('')}
        </ul>
        
        <h2>Reflection / Practice</h2>
        <p>${task.practiceQuestion || 'N/A'}</p>
        
        <div class="notes">
          <h2>My Study Notes</h2>
          <p>${notes.replace(/\n/g, '<br/>') || 'No notes taken during this session.'}</p>
        </div>
      </body>
      </html>
    `;

    const blob = new Blob([content], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${task.title.replace(/\s+/g, '_')}_study_session.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    handleExportTracking();
  };

  const exportToPDF = () => {
    window.print();
    handleExportTracking();
  };

  const handleExportTracking = async () => {
    if (!user) return;
    
    const result = await processGamificationReward(5, undefined, {
      totalPDFExports: (user.stats?.totalPDFExports || 0) + 1
    });

    if (result && result.newBadges.length > 0) {
      result.newBadges.forEach(badge => {
        addNotification({
          type: 'achievement',
          title: `${badge.icon} Badge Earned: ${badge.name}`,
          message: badge.description,
          time: new Date().toISOString(),
          read: false,
        });
      });
    }
  };

  if (!task) return null;

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-stone-900/95 md:bg-white/80 md:dark:bg-stone-900/80 md:backdrop-blur-md border-b border-stone-200 dark:border-stone-800 p-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            aria-label="Back to previous page"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="font-serif text-lg font-bold line-clamp-1 text-stone-900 dark:text-stone-100">{task.title}</h1>
            <p className="text-[10px] uppercase tracking-widest font-bold text-stone-500 dark:text-stone-400">{plan?.title}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {prevTask && (
            <button
              onClick={() => {
                navigate(`/learning-workspace?taskId=${prevTask.id}`, { state: { taskId: prevTask.id } });
              }}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold flex items-center gap-1 transition-colors"
              aria-label="Previous Day"
              title={`Previous: ${prevTask.title}`}
            >
              <ChevronLeft size={16} />
              <span className="hidden sm:inline">Prev Day</span>
            </button>
          )}
          {nextTask && (
            <button
              onClick={() => {
                navigate(`/learning-workspace?taskId=${nextTask.id}`, { state: { taskId: nextTask.id } });
              }}
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold flex items-center gap-1 transition-colors"
              aria-label="Next Day"
              title={`Next: ${nextTask.title}`}
            >
              <span className="hidden sm:inline">Next Day</span>
              <ChevronRight size={16} />
            </button>
          )}
          <button
            onClick={() => setShowTimer(!showTimer)}
            className={`p-2 rounded-full transition-colors ${showTimer ? 'bg-primary text-white' : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200'}`}
            aria-label="Toggle study timer"
            aria-pressed={showTimer}
          >
            <Timer size={20} />
          </button>
          <div className="relative">
            <button 
              onClick={() => setShowExportMenu(!showExportMenu)}
              className={`p-2 rounded-full transition-colors ${showExportMenu ? 'bg-stone-100 dark:bg-stone-800' : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200'}`}
              aria-label="Export study materials"
              aria-expanded={showExportMenu}
              aria-haspopup="true"
            >
              <Download size={20} />
            </button>
            <AnimatePresence>
              {showExportMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowExportMenu(false)}></div>
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95, y: -10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -10 }}
                    className="absolute right-0 top-full mt-2 w-44 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl z-50 overflow-hidden"
                    role="menu"
                    aria-label="Export options"
                  >
                    <button onClick={() => { exportToPDF(); setShowExportMenu(false); }} className="w-full px-4 py-3 text-left text-sm hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2 transition-colors text-stone-800 dark:text-stone-200" role="menuitem">
                      <FileText size={14} className="text-red-500" /> PDF Document
                    </button>
                    <button onClick={() => { exportToDOC(); setShowExportMenu(false); }} className="w-full px-4 py-3 text-left text-sm hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2 transition-colors text-stone-800 dark:text-stone-200" role="menuitem">
                      <FileText size={14} className="text-blue-500" /> Word (DOC)
                    </button>
                    <button onClick={() => { exportToCSV(); setShowExportMenu(false); }} className="w-full px-4 py-3 text-left text-sm hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2 transition-colors text-stone-800 dark:text-stone-200" role="menuitem">
                      <FileText size={14} className="text-green-500" /> CSV Spreadsheet
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full p-4 md:p-8 space-y-8 pb-32">
        {/* ── PDF Upload Panel (shown before content is generated) ── */}
        {showPdfPanel && !task.aiExplanation && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white dark:bg-stone-900 p-6 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-primary">
                <Upload size={18} />
                <h2 className="text-xs font-black uppercase tracking-widest">Upload Study Material (Optional)</h2>
              </div>
            </div>

            <p className="text-sm text-stone-500 dark:text-stone-400">
              Upload a PDF document and the AI will use it as the primary source to generate your lesson, summary, and practice activities.
            </p>

            {/* Drop Zone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-primary bg-primary/10 scale-[1.02] shadow-inner'
                  : pdfFile
                  ? 'border-primary/40 bg-primary/5'
                  : 'border-stone-300 dark:border-stone-700 hover:border-primary/40 hover:bg-primary/5'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={handlePdfSelect}
              />
              {isPdfProcessing ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="animate-spin text-primary" size={32} />
                  <p className="text-sm font-medium text-stone-500">Extracting text from PDF...</p>
                </div>
              ) : pdfFile ? (
                <div className="flex flex-col items-center gap-3">
                  <FileUp size={32} className="text-primary" />
                  <p className="text-sm font-bold text-stone-700 dark:text-stone-300">{pdfFile.name}</p>
                  <p className="text-xs text-stone-400">{(pdfFile.size / 1024).toFixed(0)} KB · {pdfContent.length.toLocaleString()} chars extracted</p>
                  <button
                    onClick={(e) => { e.stopPropagation(); clearPdf(); }}
                    className="text-xs text-red-500 hover:text-red-600 flex items-center gap-1 mt-1"
                  >
                    <X size={12} /> Remove
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className={`p-4 rounded-full ${isDragging ? 'bg-primary/20 text-primary' : 'bg-stone-100 dark:bg-stone-800 text-stone-400'} transition-colors duration-300`}>
                    <Upload size={32} />
                  </div>
                  <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                    {isDragging ? 'Drop it here!' : 'Click or drag PDF here'}
                  </p>
                  <p className="text-xs text-stone-400">Max 10MB · Text-based PDFs work best</p>
                </div>
              )}
            </div>

            {/* PDF Error */}
            {pdfError && (
              <div className="flex items-center gap-2 text-red-500 text-sm bg-red-50 dark:bg-red-950/30 p-3 rounded-xl">
                <AlertTriangle size={16} />
                <span>{pdfError}</span>
              </div>
            )}

            {/* Generation Error Banner */}
            {generationError && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="shrink-0 mt-0.5 text-red-500" size={18} />
                  <div className="flex-1 text-sm">
                    <p className="font-bold">Session generation failed</p>
                    <p className="text-xs mt-1 text-stone-600 dark:text-stone-300 leading-relaxed">{generationError}</p>
                  </div>
                </div>
                <div className="flex gap-2 justify-end pt-1">
                  <button
                    onClick={() => {
                      setGenerationError(null);
                      setTimeLeft(10);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-300 dark:hover:bg-stone-700 transition-colors"
                  >
                    Dismiss
                  </button>
                  <button
                    onClick={() => {
                      setGenerationError(null);
                      if (pdfFile) {
                        handleGenerateWithPdf();
                      } else {
                        handleSkipPdf(true);
                      }
                    }}
                    className="px-4 py-1.5 text-xs font-bold rounded-lg bg-primary text-white hover:bg-primary/90 transition-colors shadow-sm"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            )}

            {/* Mode Switcher: Auto Mode (Subtle) vs Manual Mode (Button) */}
            <div className="pt-2">
              <AnimatePresence mode="wait">
                {!pdfFile ? (
                  /* AUTO MODE UI */
                  <motion.div
                    key="auto-mode"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    className="flex flex-col items-center gap-4"
                  >
                    {!generationError && (
                      <div className="flex items-center gap-3 px-4 py-2 bg-stone-100/80 dark:bg-stone-800/80 md:backdrop-blur-md rounded-full border border-stone-200/50 dark:border-stone-700/50 shadow-inner">
                        <div className="relative w-4 h-4">
                          <svg className="w-full h-full -rotate-90">
                            <circle
                              cx="8" cy="8" r="7"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="text-stone-200 dark:text-stone-800"
                            />
                            <motion.circle
                              cx="8" cy="8" r="7"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="text-sky-500"
                              strokeDasharray={44}
                              animate={{ strokeDashoffset: 44 - (44 * (10 - timeLeft)) / 10 }}
                              transition={{ duration: 1, ease: "linear" }}
                            />
                          </svg>
                        </div>
                        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                          Auto-generating lesson in <span className="text-stone-900 dark:text-stone-100 font-bold">{timeLeft}s</span>
                        </span>
                      </div>
                    )}
                    
                    <button 
                      onClick={() => handleSkipPdf(true)}
                      className="w-full py-3 bg-[#0ea5e9] text-white font-bold rounded-xl shadow-lg shadow-sky-500/20 hover:bg-[#0284c7] transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
                    >
                      <Sparkles size={16} /> Generate Now
                    </button>
                  </motion.div>
                ) : (
                  /* MANUAL MODE UI */
                  <motion.div
                    key="manual-mode"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                  >
                    <button
                      onClick={handleGenerateWithPdf}
                      disabled={isPdfProcessing}
                      className="w-full py-4 bg-[#0ea5e9] text-white font-bold rounded-2xl shadow-xl shadow-sky-500/20 hover:bg-[#0284c7] transition-all flex items-center justify-center gap-3 group active:scale-[0.98] disabled:opacity-50"
                    >
                      <Sparkles size={20} className="group-hover:rotate-12 transition-transform" />
                      Generate from PDF
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {isLoading ? (
          <div role="status" aria-live="polite" aria-label="Loading lesson content" className="space-y-8">
            <div className="space-y-3">
              <Skeleton variant="text" className="h-4 w-36" />
              <Skeleton variant="text" className="h-6 w-4/5" />
            </div>
            <div className="bg-white dark:bg-stone-900 p-6 sm:p-8 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-4">
              <Skeleton variant="text" className="h-5 w-48" />
              <Skeleton variant="text" className="h-4 w-full" />
              <Skeleton variant="text" className="h-4 w-11/12" />
              <Skeleton variant="text" className="h-4 w-4/5" />
              <Skeleton className="h-36 w-full rounded-xl mt-2" />
              <Skeleton variant="text" className="h-4 w-full" />
              <Skeleton variant="text" className="h-4 w-5/6" />
            </div>
            <div className="space-y-3">
              <Skeleton variant="text" className="h-4 w-44" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
        ) : task.aiExplanation ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={task.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-8"
            >
              {/* Timer Overlay */}
              {showTimer && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden print:hidden"
                >
                  <div className="bg-stone-900 text-white p-6 rounded-2xl shadow-2xl mb-8">
                    <StudyTimer
                      initialMinutes={task.durationMinutes}
                      onStop={() => setShowTimer(false)}
                      onComplete={() => { }}
                    />
                  </div>
                </motion.div>
              )}

              <div className="space-y-8">
                {/* Main Content Area */}
                <div className="space-y-8">
                  {/* Language Mismatch Alert Banner */}
                  {isLanguageMismatch && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-900 dark:text-amber-200">
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-amber-600 dark:text-amber-400 text-xl shrink-0">translate</span>
                        <div>
                          <p className="text-xs font-bold">Language Setting Changed</p>
                          <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                            This lesson was generated in {taskLangLabel}, but your current preferred language is {userPreferredLangLabel}.
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={handleRegenerateInPreferredLanguage}
                        disabled={isRegeneratingLang}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all disabled:opacity-50 shrink-0 self-end sm:self-auto"
                      >
                        {isRegeneratingLang ? (
                          <>
                            <span className="animate-spin material-symbols-outlined text-sm">progress_activity</span>
                            Regenerating...
                          </>
                        ) : (
                          <>
                            <span className="material-symbols-outlined text-sm">refresh</span>
                            Regenerate in {userPreferredLangLabel}
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Objective */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 text-primary">
                      <Sparkles size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Learning Objective</h2>
                    </div>
                    <p className="text-lg font-serif font-medium leading-relaxed italic text-stone-700 dark:text-stone-300">
                      "{task.learningObjective}"
                    </p>
                  </section>

                  {/* Explanation */}
                  <section className="bg-white dark:bg-stone-900 p-4 sm:p-6 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                      <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400 shrink-0">
                        <BookOpen size={18} />
                        <h2 className="text-xs font-black uppercase tracking-widest">Concept Explanation</h2>
                      </div>
                      
                      {/* Lesson Mode Switcher */}
                      <div role="group" aria-label="Lesson delivery mode" className="grid grid-cols-3 sm:flex w-full sm:w-auto bg-stone-100 dark:bg-stone-800 p-1 rounded-lg">
                        {(['standard', 'socratic', 'story'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={lessonMode === m}
                            onClick={() => {
                              setLessonMode(m);
                              if (task.aiExplanation) fetchSession(); // Auto-regenerate on mode change if content exists
                            }}
                            className={`flex-1 sm:flex-initial text-center justify-center px-2.5 sm:px-3 py-1.5 sm:py-1 text-[10px] font-black uppercase tracking-wider sm:tracking-widest rounded-md transition-all whitespace-nowrap shrink-0 ${
                              lessonMode === m 
                                ? 'bg-white dark:bg-stone-700 text-primary shadow-sm' 
                                : 'text-stone-400 hover:text-stone-600 dark:hover:text-stone-300'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="prose-content max-w-none">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={markdownTableComponents}
                      >
                        {normalizeMarkdown(task.aiExplanation || '')}
                      </ReactMarkdown>
                    </div>
                  </section>

                  {/* Practice Tasks */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                      <Play size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">What To Practice Today</h2>
                    </div>
                    <div className="space-y-3">
                      {task.practiceActivities?.map((activity, index) => (
                        <div key={index} className="flex gap-4 p-4 bg-stone-100 dark:bg-stone-900/50 rounded-xl border border-stone-200 dark:border-stone-800">
                          <div className="h-6 w-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold shrink-0">
                            {index + 1}
                          </div>
                          <div className="text-sm font-medium">
                            {typeof activity === 'string' ? (
                              activity
                            ) : typeof activity === 'object' && activity !== null ? (
                              <>
                                <p className="font-bold">{(activity as any).step || (activity as any).title}</p>
                                <p className="text-stone-500 dark:text-stone-400 text-xs">{(activity as any).description}</p>
                              </>
                            ) : (
                              'Practice Task'
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Curated Video Resources — Rebranded from "Video Generation" */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                      <Video size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Curated Video Mentorship</h2>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      AI-selected educational videos from trusted channels, matched to your current topic.
                    </p>
                    <VideoResources
                      key={`video-${task.id}`}
                      topic={task.title}
                      subject={(plan?.subject && plan.subject !== 'AI Generated') ? plan.subject : (plan?.title || '')}
                      learningObjective={task.learningObjective}
                      lessonDescription={task.description}
                      difficulty={plan?.difficulty}
                      tags={task.tags}
                      context={{
                        planId: plan?.id,
                        taskId: task?.id,
                        planTitle: plan?.title,
                        subject: (plan?.subject && plan.subject !== 'AI Generated') ? plan.subject : (plan?.title || ''),
                        difficulty: plan?.difficulty,
                        lessonTitle: task.title,
                        learningObjective: task.learningObjective,
                        lessonDescription: task.description,
                        tags: task.tags,
                        preferredLanguage: videoLanguage,
                        userId: user?.id,
                      }}
                    />
                  </section>

                  {/* Reflection */}
                  <section className="bg-primary/5 dark:bg-primary/10 p-6 rounded-2xl border border-primary/20 space-y-4">
                    <div className="flex items-center gap-2 text-primary">
                      <Sparkles size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Practice Activity</h2>
                    </div>
                    <p className="text-sm font-medium text-stone-800 dark:text-stone-200 leading-relaxed">
                      {task.practiceQuestion}
                    </p>
                  </section>

                  {/* Interactive Quiz Module — Phase 4 */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                      <Brain size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Test Your Knowledge</h2>
                    </div>
                    <QuizModule
                      key={`quiz-${task.id}`}
                      topic={task.title}
                      lessonContent={task.aiExplanation || ''}
                      difficulty={plan?.difficulty || 'Beginner'}
                    />
                  </section>

                  {/* Active Recall Flashcards */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                      <Lightbulb size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Active Recall Drills</h2>
                    </div>
                    <FlashcardModule
                      key={`flashcard-${task.id}`}
                      topic={task.title}
                      content={task.aiExplanation || ''}
                    />
                  </section>

                  {/* AI Cheat Sheet */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                      <FileText size={18} />
                      <h2 className="text-xs font-black uppercase tracking-widest">Mastery Reference</h2>
                    </div>
                    <CheatSheetModule
                      key={`cheatsheet-${task.id}`}
                      topic={task.title}
                      content={task.aiExplanation || ''}
                    />
                  </section>

                </div>

                {/* Notes Area */}
                <div className="space-y-6 pt-8 border-t border-stone-200 dark:border-stone-800">
                    <div className="bg-white dark:bg-stone-900 glass-card noise-overlay p-6 sm:p-8 rounded-[2rem] border border-stone-200 dark:border-stone-800 shadow-xl min-h-[280px] max-h-[480px] flex flex-col relative group transition-all hover:shadow-primary/5">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-600 dark:text-stone-300">
                          <FileText size={20} />
                        </div>
                        <div>
                          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-stone-500 dark:text-stone-400">Neural Codex</h2>
                          <p className="text-xs font-bold text-stone-800 dark:text-stone-100">Personal Study Insights</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <AnimatePresence>
                          {isSaving && (
                            <motion.div 
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              className="flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary rounded-full border border-primary/20"
                            >
                              <Loader2 size={12} className="animate-spin" />
                              <span className="text-[9px] font-black uppercase tracking-widest">Syncing...</span>
                            </motion.div>
                          )}
                        </AnimatePresence>
                        {!isSaving && (
                           <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex items-center gap-1.5 text-emerald-500"
                           >
                             <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                               <span className="status-dot-outer" />
                               <span className="status-dot-inner w-2.5 h-2.5" />
                             </span>
                             <span className="text-[10px] font-bold uppercase tracking-wider">Secured</span>
                           </motion.div>
                        )}
                      </div>
                    </div>
                    <textarea
                      value={notes}
                      onChange={handleNoteChange}
                      aria-label="Personal study insights and notes"
                      placeholder="Start capturing your insights, mental models, or key takeaways..."
                      className="flex-1 w-full bg-transparent resize-none outline-none text-base sm:text-lg leading-relaxed placeholder-stone-400 dark:placeholder-stone-500 font-serif selection:bg-primary/20 text-stone-800 dark:text-stone-100"
                    />
                    <div className="pt-4 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between mt-2">
                      <div className="flex items-center gap-4">
                        <div className="flex flex-col">
                          <span className="text-base font-black tracking-tighter tabular-nums text-stone-800 dark:text-stone-100">
                            {notes.split(/\s+/).filter(Boolean).length}
                          </span>
                          <span className="text-[9px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                            Words
                          </span>
                        </div>
                        <div className="w-px h-5 bg-stone-200 dark:border-stone-800" />
                        <div className="flex flex-col">
                          <span className="text-base font-black tracking-tighter tabular-nums text-stone-800 dark:text-stone-100">
                            {Math.ceil(notes.length / 500) || 1}
                          </span>
                          <span className="text-[9px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                            Nodes
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                        <Save size={13} className="text-primary" /> Auto-Saved
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleMarkComplete}
                    className="w-full py-4 bg-primary text-white font-bold rounded-2xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all flex items-center justify-center gap-2 group print:hidden"
                  >
                    <CheckCircle size={20} className="group-hover:scale-110 transition-transform" />
                    Mark Session Complete
                  </button>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        ) : (
          <div
            role="alert"
            className="bg-white dark:bg-stone-900 p-8 rounded-2xl border border-stone-200 dark:border-stone-800 text-center space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                {generationError ? 'Could Not Load Lesson Content' : 'Lesson Content Unavailable'}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                {generationError || `Content for "${task.title}" is not available yet.`}
              </p>
            </div>
            <button
              onClick={() => fetchSession(true)}
              className="px-5 py-2.5 bg-primary text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-primary/90 transition-colors"
            >
              Retry Loading Lesson
            </button>
          </div>
        )}
      </main>

      {/* ── Print-Only Layout (Hidden in UI) ── */}
      <div className="hidden print:block fixed inset-0 bg-white z-[9999] overflow-y-auto p-12 text-black">
        <div className="max-w-4xl mx-auto space-y-10">
          <div className="border-b-4 border-sky-500 pb-6">
            <h1 className="text-4xl font-serif font-black text-sky-600 mb-2">{task.title}</h1>
            <div className="flex justify-between text-sm font-bold text-stone-500 uppercase tracking-widest">
              <span>Study Session Document</span>
              <span>{plan?.title || 'General Plan'}</span>
            </div>
          </div>

          <section className="space-y-4">
            <h2 className="text-xl font-black uppercase tracking-tighter text-stone-800 border-l-4 border-sky-500 pl-4">Learning Objective</h2>
            <p className="text-lg font-serif italic text-stone-600">"{task.learningObjective}"</p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-black uppercase tracking-tighter text-stone-800 border-l-4 border-sky-500 pl-4">Core Explanation</h2>
            <div className="prose prose-stone dark:prose-invert max-w-none">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={markdownTableComponents}
              >
                {normalizeMarkdown(task.aiExplanation || '')}
              </ReactMarkdown>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-black uppercase tracking-tighter text-stone-800 border-l-4 border-sky-500 pl-4">Practice Activities</h2>
            <div className="grid grid-cols-1 gap-3">
              {task.practiceActivities?.map((activity, index) => (
                <div key={index} className="flex gap-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
                  <div className="font-bold text-sky-600">{index + 1}.</div>
                  <div className="font-medium">
                    {typeof activity === 'string' ? (
                      activity
                    ) : typeof activity === 'object' && activity !== null ? (
                      <>
                        <div className="font-bold">{(activity as any).step || (activity as any).title}</div>
                        <div className="text-stone-500 text-xs">{(activity as any).description}</div>
                      </>
                    ) : (
                      'Practice Task'
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-sky-50 p-6 rounded-2xl border border-sky-200">
            <h2 className="text-lg font-black uppercase tracking-tighter text-sky-700 mb-2">Practice Exercise</h2>
            <p className="text-stone-800">{task.practiceQuestion}</p>
          </section>

          {notes && (
            <section className="bg-amber-50/30 p-8 rounded-2xl border border-amber-100 mt-12">
              <h2 className="text-xl font-black uppercase tracking-tighter text-amber-700 mb-4">My Personal Notes</h2>
              <div className="whitespace-pre-wrap font-serif text-lg leading-relaxed text-stone-700">
                {notes}
              </div>
            </section>
          )}

          <footer className="mt-20 pt-8 border-t border-stone-100 flex justify-between items-center text-[10px] font-bold text-stone-400 uppercase tracking-widest">
            <div>Generated by ReLearn.ai</div>
            <div>{new Date().toLocaleDateString()}</div>
          </footer>
        </div>
      </div>

      {/* Mobile Action Bar */}
      {!isLoading && task.aiExplanation && (
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-white/95 dark:bg-stone-900/95 border-t border-stone-200 dark:border-stone-800 md:hidden print:hidden z-40">
          <button
            onClick={handleMarkComplete}
            className="w-full py-4 bg-primary text-white font-bold rounded-2xl shadow-lg shadow-primary/20 flex items-center justify-center gap-2"
          >
            <CheckCircle size={20} />
            Complete Session
          </button>
        </div>
      )}
    </div>
  );
};

export default LearningWorkspace;
