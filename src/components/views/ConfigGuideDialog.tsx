import { useApp } from '../../context/AppContext';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

export function ConfigGuideDialog() {
  const {
    configGuideOpen,
    setConfigGuideOpen,
    setActiveRoute,
    supabaseStatus,
    missingSupabaseVars,
    supabaseError,
    t,
  } = useApp();

  return (
    <Dialog
      open={configGuideOpen}
      onClose={() => setConfigGuideOpen(false)}
      title={t('guide.title')}
      description={t('guide.subtitle')}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => setConfigGuideOpen(false)}>
            {t('common.close')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setConfigGuideOpen(false);
              setActiveRoute('integrations');
            }}
          >
            {t('nav.integrations')}
          </Button>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('guide.step1Title')}
            </h3>
            <span
              className={`text-xs font-medium ${
                supabaseStatus === 'connected'
                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                  : supabaseStatus === 'error'
                    ? 'text-[#DC2626] dark:text-[#F87171]'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {supabaseStatus === 'connected'
                ? t('common.connected')
                : supabaseStatus === 'checking'
                  ? t('common.checking')
                  : t('common.connectionError')}
            </span>
          </div>
          <p className="mt-1 leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
            {t('guide.step1Body')}
          </p>
          {missingSupabaseVars.length > 0 && (
            <p className="mt-2 font-mono text-xs text-[#DC2626] dark:text-[#F87171]">
              Missing: {missingSupabaseVars.join(', ')}
            </p>
          )}
          {missingSupabaseVars.length === 0 && supabaseError && (
            <p className="mt-2 text-xs text-[#DC2626] dark:text-[#F87171]">{supabaseError}</p>
          )}
        </div>

        <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
          <h3 className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {t('guide.step2Title')}
          </h3>
          <p className="mt-1 leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
            {t('guide.step2Body')}
          </p>
        </div>

        <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
          <h3 className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {t('guide.step3Title')}
          </h3>
          <p className="mt-1 leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
            {t('guide.step3Body')}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
