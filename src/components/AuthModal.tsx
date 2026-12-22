import React, { useState } from 'react';
import {
  X,
  User,
  KeyRound,
  LogIn,
  UserPlus,
  CloudCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
  LogOut,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  signUpUser,
  signInUser,
  signOutUser,
  syncUserDataToCloud,
  validateUsername,
  validatePassword,
  normalizeAlphanumeric,
} from '../utils/authService';
import {
  AcademicYear,
  GradebookStructure,
  AllGradesStore,
  StudentNote,
  WeeklyScheduleStore,
  ExamPaper,
  UserSession,
  CloudGradebookData,
} from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserSession | null;
  onLoginSuccess: (user: UserSession, cloudData: CloudGradebookData | null) => void;
  onLogoutSuccess: () => void;
  currentLocalData: {
    years: AcademicYear[];
    structure: GradebookStructure;
    sectionStructures?: Record<string, GradebookStructure>;
    scores: AllGradesStore;
    studentNotes: StudentNote[];
    weeklySchedule?: WeeklyScheduleStore;
    examPapers?: ExamPaper[];
  };
  onDataSyncRequested?: () => Promise<void>;
  isSyncing?: boolean;
  lastSyncedAt?: string | null;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onLogoutSuccess,
  currentLocalData,
  onDataSyncRequested,
  isSyncing = false,
  lastSyncedAt = null,
}) => {
  const [activeTab, setActiveTab] = useState<'login' | 'signup'>('login');

  // Form states
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Status states
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setDisplayName('');
    setUsername('');
    setPassword('');
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleTabChange = (tab: 'login' | 'signup', preserveInputs = true) => {
    setActiveTab(tab);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!preserveInputs) {
      setDisplayName('');
      setUsername('');
      setPassword('');
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanUsername = normalizeAlphanumeric(username.trim());
    const cleanPassword = normalizeAlphanumeric(password);

    const uVal = validateUsername(cleanUsername);
    if (!uVal.isValid) {
      setErrorMessage(uVal.error || 'اسم المستخدم غير صحيح');
      return;
    }

    const pVal = validatePassword(cleanPassword);
    if (!pVal.isValid) {
      setErrorMessage(pVal.error || 'الرمز غير صحيح');
      return;
    }

    if (!displayName.trim()) {
      setErrorMessage('يرجى كتابة الاسم الكامل للمدرس');
      return;
    }

    setIsLoading(true);
    try {
      const result = await signUpUser({
        displayName: displayName.trim(),
        username: cleanUsername,
        password: cleanPassword,
        currentLocalData,
      });

      setSuccessMessage('تم إنشاء الحساب بنجاح، وتم حفظ جميع بيانات السجل الحالية على حسابك السحابي.');
      setTimeout(() => {
        onLoginSuccess(result.session, null);
        onClose();
        resetForm();
      }, 1500);
    } catch (err: any) {
      const msg = err?.message || 'حدث خطأ أثناء إنشاء الحساب، يرجى المحاولة مجدداً';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanUsername = normalizeAlphanumeric(username.trim());
    const cleanPassword = normalizeAlphanumeric(password);

    const uVal = validateUsername(cleanUsername);
    if (!uVal.isValid) {
      setErrorMessage(uVal.error || 'اسم المستخدم غير صحيح');
      return;
    }

    if (!cleanPassword) {
      setErrorMessage('يرجى إدخال الرمز السري');
      return;
    }

    setIsLoading(true);
    try {
      const result = await signInUser(cleanUsername, cleanPassword);

      setSuccessMessage(`أهلاً بك مجدداً أ. ${result.user.displayName}! جاري مزامنة بياناتك...`);
      setTimeout(() => {
        onLoginSuccess(result.session, result.cloudData);
        onClose();
        resetForm();
      }, 1200);
    } catch (err: any) {
      const msg = err?.message || 'تعذر تسجيل الدخول، يرجى التأكد من اسم المستخدم والرمز';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    signOutUser();
    onLogoutSuccess();
    onClose();
    resetForm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shadow-inner">
              <ShieldCheck className="w-5 h-5 text-blue-200" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                {currentUser ? 'إدارة حساب السجل السحابي' : 'تسجيل الحساب والمزامنة السحابية'}
              </h3>
              <p className="text-xs text-blue-100 font-medium mt-0.5">
                {currentUser
                  ? `الحساب الحالي: @${currentUser.username}`
                  : 'احفظ بياناتك ودرجاتك سحابياً وتنقل بها بين أجهزتك'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5">
          {currentUser ? (
            /* Logged-In State View */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg flex-shrink-0 shadow-sm">
                  {currentUser.displayName ? currentUser.displayName.charAt(0) : 'م'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-800 text-sm truncate">
                      {currentUser.displayName}
                    </h4>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full flex items-center gap-1">
                      <CloudCheck className="w-3 h-3" />
                      متصل سحابياً
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] mt-0.5" dir="ltr">
                    @{currentUser.username}
                  </p>
                  <div className="mt-2.5 p-2 bg-emerald-50/80 border border-emerald-200/80 rounded-lg text-[11px] text-emerald-900 leading-relaxed flex items-center gap-1.5">
                    <span className="relative flex h-2 w-2 flex-shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                    </span>
                    <span>
                      <strong>مزامنة حية بين جميع أجهزتك:</strong> أي درجات يتم إدخالها على هذا الجهاز أو أي جهاز آخر تظهر مباشرة وبشكل فوري دون الحاجة لتسجيل الخروج.
                    </span>
                  </div>
                </div>
              </div>

              {/* Sync status info */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <div>
                  <span className="text-slate-400 font-medium">آخر مزامنة سحابية:</span>
                  <span className="font-semibold text-slate-700 mr-1.5">
                    {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString('ar-IQ') : 'الآن'}
                  </span>
                </div>
                {onDataSyncRequested && (
                  <button
                    onClick={onDataSyncRequested}
                    disabled={isSyncing}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'جاري المزامنة...' : 'مزامنة يدوية'}
                  </button>
                )}
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                >
                  العودة للسجل
                </button>
                <button
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  تسجيل الخروج
                </button>
              </div>
            </div>
          ) : (
            /* Auth Tabs (Login / Sign Up) */
            <div>
              {/* Tab Selector */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-4 border border-slate-200">
                <button
                  type="button"
                  onClick={() => handleTabChange('login')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-lg transition-all ${
                    activeTab === 'login'
                      ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  تسجيل دخول
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('signup')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-lg transition-all ${
                    activeTab === 'signup'
                      ? 'bg-white text-blue-700 shadow-sm border border-slate-200/60'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  إنشاء حساب جديد
                </button>
              </div>

              {/* Error Message banner with instant Action to Create Account */}
              {errorMessage && (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col gap-2.5 animate-in fade-in">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-rose-600" />
                    <span className="font-semibold leading-relaxed">{errorMessage}</span>
                  </div>
                  {activeTab === 'login' && errorMessage.includes('غير مسجل') && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('signup', true)}
                      className="self-start px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shadow-sm transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>اضغط هنا لإنشاء حساب جديد بهذا الاسم الآن</span>
                    </button>
                  )}
                </div>
              )}

              {/* Success Message banner */}
              {successMessage && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600" />
                  <span className="font-semibold leading-relaxed">{successMessage}</span>
                </div>
              )}

              {/* Notice for sign up existing data preservation */}
              {activeTab === 'signup' && (
                <div className="mb-4 p-2.5 bg-blue-50/80 border border-blue-200/80 rounded-xl text-blue-900 text-[11px] leading-relaxed flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <strong className="font-bold text-blue-950">حفظ تلقائي للبيانات:</strong> سيتم رفع
                    وحفظ جميع الطلاب والدرجات المسجلة حالياً تلقائياً إلى حسابك الجديد دون أي فقدان.
                  </div>
                </div>
              )}

              {/* Form Content */}
              <form onSubmit={activeTab === 'login' ? handleSignIn : handleSignUp} className="space-y-3.5">
                {/* Full Name field (Only in Sign Up) */}
                {activeTab === 'signup' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      الاسم الكامل للمدرس <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثال: أ. علي الجنابي"
                        className="w-full pl-3 pr-9 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                        required
                        disabled={isLoading}
                      />
                      <User className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                    </div>
                  </div>
                )}

                {/* Username field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      اسم المستخدم <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">
                      (أحرف إنجليزية وأرقام فقط)
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      value={username}
                      onChange={(e) =>
                        setUsername(normalizeAlphanumeric(e.target.value).replace(/[^a-zA-Z0-9_]/g, ''))
                      }
                      placeholder="مثال: ali_teacher2026"
                      className="w-full pl-3 pr-9 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] transition-all text-left"
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      disabled={isLoading}
                    />
                    <User className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                  </div>
                  {activeTab === 'signup' && (
                    <p className="text-[10px] text-slate-500 mt-1">
                      خاص بك وحدك ولا يمكن تكراره؛ احجز اسم المستخدم أولاً.
                    </p>
                  )}
                </div>

                {/* Password field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      الرمز السري <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400">
                      (أحرف أو أرقام، 4 خانات على الأقل)
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(normalizeAlphanumeric(e.target.value))}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-9 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] transition-all text-left"
                      dir="ltr"
                      required
                      disabled={isLoading}
                    />
                    <KeyRound className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute left-3 top-2.5 text-slate-400 hover:text-slate-600 transition-colors"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-2.5 px-4 bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 text-white font-bold text-xs rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري المعالجة...</span>
                      </>
                    ) : activeTab === 'login' ? (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>تسجيل الدخول ومزامنة البيانات</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>حجز اسم المستخدم وإنشاء الحساب</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Bottom toggle helper */}
              <div className="mt-4 pt-3 border-t border-slate-100 text-center">
                {activeTab === 'login' ? (
                  <p className="text-xs text-slate-600">
                    ليس لديك حساب سحابي بعد؟{' '}
                    <button
                      type="button"
                      onClick={() => handleTabChange('signup')}
                      className="text-blue-700 font-bold hover:underline"
                    >
                      إنشاء حساب وحجز اسمك
                    </button>
                  </p>
                ) : (
                  <p className="text-xs text-slate-600">
                    لديك حساب بالفعل؟{' '}
                    <button
                      type="button"
                      onClick={() => handleTabChange('login')}
                      className="text-blue-700 font-bold hover:underline"
                    >
                      تسجيل الدخول بحسابك
                    </button>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
