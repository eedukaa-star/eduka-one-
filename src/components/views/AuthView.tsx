import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Logo } from '../ui/Logo';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthView() {
  const {
    theme,
    toggleTheme,
    language,
    setLanguage,
    supabaseConfigured,
    supabaseStatus,
    supabaseError,
    passwordRecoveryActive,
    clearPasswordRecovery,
    authViewMode,
    pendingAuthAction,
    closeAuth,
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
    t,
  } = useApp();

  const [mode, setMode] = useState<AuthMode>(passwordRecoveryActive ? 'reset' : authViewMode);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!passwordRecoveryActive) {
      setMode(authViewMode);
    }
  }, [authViewMode, passwordRecoveryActive]);

  const effectiveMode: AuthMode = passwordRecoveryActive ? 'reset' : mode;

  const switchMode = (next: AuthMode) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setMode(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (effectiveMode === 'reset') {
      if (password.length < 8) {
        setErrorMsg(t('auth.passwordMin'));
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(t('auth.passwordMismatch'));
        return;
      }
      setSubmitting(true);
      const res = await updatePassword(password);
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error ?? t('auth.genericError'));
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg(t('auth.resetSuccess'));
      setMode('login');
      return;
    }

    if (!email.trim()) {
      setErrorMsg(t('auth.emailRequired'));
      return;
    }

    setSubmitting(true);

    if (effectiveMode === 'login') {
      const res = await signIn(email, password);
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error ?? t('auth.genericError'));
      }
      return;
    }

    if (effectiveMode === 'register') {
      if (!fullName.trim()) {
        setSubmitting(false);
        setErrorMsg(t('auth.nameRequired'));
        return;
      }
      if (password.length < 8) {
        setSubmitting(false);
        setErrorMsg(t('auth.passwordMin'));
        return;
      }
      const res = await signUp({ email, password, fullName, phone });
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error ?? t('auth.genericError'));
        return;
      }
      if (res.needsEmailConfirmation) {
        setSuccessMsg(t('auth.verifyEmailSent'));
      }
      return;
    }

    if (effectiveMode === 'forgot') {
      const res = await requestPasswordReset(email);
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error ?? t('auth.genericError'));
        return;
      }
      setSuccessMsg(t('auth.resetEmailSent'));
    }
  };

  const inputClass =
    'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#6B7280] transition-colors focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:placeholder:text-[#8B929E] dark:focus:border-[#2CA580]';

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7F8] text-[#111827] dark:bg-[#0E0F11] dark:text-[#F3F4F6]">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={closeAuth}
            className="inline-flex items-center cursor-pointer focus-visible:outline-none"
            aria-label="E-Duka Marketplace"
          >
            <Logo />
          </button>
          {!passwordRecoveryActive && (
            <button
              type="button"
              onClick={closeAuth}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#F3F4F6] cursor-pointer dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB] dark:hover:bg-[#1F2226]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {language === 'rw' ? 'Subira ku isoko' : 'Back to Marketplace'}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label={t('header.languageLabel')}
            className="inline-flex items-center rounded-lg bg-[#E5E7EB]/60 p-0.5 dark:bg-[#1F2226]"
          >
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                language === 'en'
                  ? 'bg-white text-[#111827] shadow-xs dark:bg-[#131416] dark:text-[#F3F4F6]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLanguage('rw')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                language === 'rw'
                  ? 'bg-white text-[#111827] shadow-xs dark:bg-[#131416] dark:text-[#F3F4F6]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              RW
            </button>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === 'light' ? t('header.switchThemeDark') : t('header.switchThemeLight')
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] cursor-pointer dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF]"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">
          <Card padding="lg">
            <div className="mb-6">
              <h1 className="text-[22px] font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
                {effectiveMode === 'login' && t('auth.loginTitle')}
                {effectiveMode === 'register' && t('auth.registerTitle')}
                {effectiveMode === 'forgot' && t('auth.forgotTitle')}
                {effectiveMode === 'reset' && t('auth.resetTitle')}
              </h1>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                {effectiveMode === 'login' && t('auth.loginSubtitle')}
                {effectiveMode === 'register' && t('auth.registerSubtitle')}
                {effectiveMode === 'forgot' && t('auth.forgotSubtitle')}
                {effectiveMode === 'reset' && t('auth.resetSubtitle')}
              </p>
            </div>

            {!passwordRecoveryActive && pendingAuthAction && (
              <div className="mb-4 rounded-lg border border-[#0D6E52]/25 bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#0D6E52] dark:border-[#2CA580]/30 dark:bg-[#0F2A22] dark:text-[#6EE7B7]">
                {language === 'rw'
                  ? 'Injira kugira ngo ukomeze igikorwa wahisemo.'
                  : 'Sign in or create an account to continue your selected action.'}
              </div>
            )}

            {!supabaseConfigured && (
              <div className="mb-4 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] px-3.5 py-2.5 text-xs text-[#DC2626] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F87171]">
                {supabaseError ?? t('auth.notConfigured')}
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3.5 py-2.5 text-xs text-[#DC2626] dark:text-[#F87171]"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-4 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3.5 py-2.5 text-xs text-[#15803D] dark:text-[#4ADE80]"
              >
                {successMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {effectiveMode === 'register' && (
                <>
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                    >
                      {t('auth.fullNameLabel')}
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-phone"
                      className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                    >
                      {t('auth.phoneLabel')}
                    </label>
                    <input
                      id="auth-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+250 78..."
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              {effectiveMode !== 'reset' && (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              {(effectiveMode === 'login' ||
                effectiveMode === 'register' ||
                effectiveMode === 'reset') && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                    >
                      {effectiveMode === 'reset'
                        ? t('auth.newPasswordLabel')
                        : t('auth.passwordLabel')}
                    </label>
                    {effectiveMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer dark:text-[#2CA580]"
                      >
                        {t('auth.forgotLink')}
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    autoComplete={effectiveMode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              {effectiveMode === 'reset' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                  >
                    {t('auth.confirmPasswordLabel')}
                  </label>
                  <input
                    id="auth-confirm-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                disabled={submitting || !supabaseConfigured}
                className="w-full"
              >
                {submitting
                  ? t('auth.submitting')
                  : effectiveMode === 'login'
                    ? t('auth.signInCta')
                    : effectiveMode === 'register'
                      ? t('auth.registerCta')
                      : effectiveMode === 'forgot'
                        ? t('auth.forgotCta')
                        : t('auth.resetCta')}
              </Button>
            </form>

            <div className="mt-5 border-t border-[#E5E7EB] pt-4 text-center text-[13px] text-[#6B7280] dark:border-[#272A30] dark:text-[#9CA3AF]">
              {effectiveMode === 'login' && (
                <>
                  {t('auth.noAccount')}{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-medium text-[#0D6E52] hover:underline cursor-pointer dark:text-[#2CA580]"
                  >
                    {t('auth.createOne')}
                  </button>
                </>
              )}
              {(effectiveMode === 'register' || effectiveMode === 'forgot') && (
                <>
                  {t('auth.haveAccount')}{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-medium text-[#0D6E52] hover:underline cursor-pointer dark:text-[#2CA580]"
                  >
                    {t('auth.backToLogin')}
                  </button>
                </>
              )}
              {effectiveMode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    clearPasswordRecovery();
                    switchMode('login');
                  }}
                  className="font-medium text-[#0D6E52] hover:underline cursor-pointer dark:text-[#2CA580]"
                >
                  {t('auth.backToLogin')}
                </button>
              )}
            </div>
          </Card>

          {!passwordRecoveryActive && (
            <div className="mt-4 flex justify-center sm:hidden">
              <button
                type="button"
                onClick={closeAuth}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {language === 'rw' ? 'Subira ku isoko' : 'Back to Marketplace'}
              </button>
            </div>
          )}

          <p className="mt-4 text-center text-xs text-[#6B7280] dark:text-[#8B929E]">
            {t('brand.region')} ·{' '}
            {supabaseStatus === 'connected'
              ? `Supabase ${t('common.connected')}`
              : supabaseStatus === 'checking'
                ? t('common.checking')
                : t('common.connectionError')}
          </p>
        </div>
      </main>
    </div>
  );
}
