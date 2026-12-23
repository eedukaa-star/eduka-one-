import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { listCustomerDebts, submitCustomerDebtPayment } from '../../lib/customerApi';
import { formatDate, formatRWF } from '../../lib/format';
import type { CustomerDebtViewRecord } from '../../types/customer';
import type { PaymentMethod } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

export function CustomerDebtsView() {
  const { authSession, userProfile, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [debts, setDebts] = useState<CustomerDebtViewRecord[]>([]);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [payingDebt, setPayingDebt] = useState<CustomerDebtViewRecord | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('mtn_momo');
  const [payerPhone, setPayerPhone] = useState(userProfile?.phone ?? '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listCustomerDebts(accessToken);
    if (res.error) setError(res.error);
    setDebts(res.data?.debts ?? []);
    setTotalOutstanding(res.data?.totalOutstandingRwf ?? 0);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPayDialog = (debt: CustomerDebtViewRecord) => {
    setPayingDebt(debt);
    setAmountInput(String(debt.outstanding_balance_rwf));
    setMethod('mtn_momo');
    setPayerPhone(userProfile?.phone ?? '');
    setNotes('');
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !payingDebt) return;
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0 || amount > payingDebt.outstanding_balance_rwf) {
      setError('Enter a valid amount up to the outstanding balance.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await submitCustomerDebtPayment(accessToken, payingDebt.id, {
      amountRwf: Math.round(amount),
      method,
      payerPhone: payerPhone.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to submit payment.');
      return;
    }
    setPayingDebt(null);
    setNotice(
      `Payment ${res.data.payment.payment_reference} submitted (${res.data.payment.status.replace(/_/g, ' ')}). ${res.data.instructions}`
    );
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('cust.debts.title')}
        description={t('cust.debts.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-5 py-3.5 text-xs text-[#4B5563] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB]">
        {t('cust.debts.readOnlyNote')}
      </div>

      <Card>
        <p className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
          Total outstanding balance
        </p>
        <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
          {formatRWF(totalOutstanding, language)}
        </p>
      </Card>

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card>
          <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        </Card>
      ) : debts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Wallet className="h-5 w-5" />}
            title={t('cust.debts.emptyTitle')}
            description={t('cust.debts.emptyDesc')}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {debts.map((debt) => (
            <Card key={debt.id} className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {debt.reference_code}
                    </span>
                    <span className="text-[#D1D5DB] dark:text-[#374151]">·</span>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        debt.status === 'settled'
                          ? 'text-[#0D6E52] dark:text-[#2CA580]'
                          : debt.is_overdue
                            ? 'text-[#B91C1C] dark:text-[#F87171]'
                            : 'text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {debt.is_overdue && debt.status !== 'settled' ? 'Overdue' : debt.status}
                    </span>
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {debt.merchant?.business_name ?? 'Merchant'}
                    {debt.due_date ? ` · Due ${formatDate(debt.due_date, language)}` : ''}
                  </p>
                  <p className="text-xs text-[#6B7280] tabular-nums dark:text-[#8B929E]">
                    Principal {formatRWF(debt.total_amount_rwf, language)} · Paid{' '}
                    {formatRWF(debt.paid_amount_rwf, language)}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <span className="font-mono text-base font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                    {formatRWF(debt.outstanding_balance_rwf, language)}
                  </span>
                  {debt.status !== 'settled' && debt.outstanding_balance_rwf > 0 && (
                    <Button variant="primary" size="sm" onClick={() => openPayDialog(debt)}>
                      {t('cust.debts.submitPayment')}
                    </Button>
                  )}
                </div>
              </div>

              {debt.payments.length > 0 && (
                <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                  <p className="mb-2 text-xs font-semibold text-[#6B7280] dark:text-[#9CA3AF]">
                    Payment history
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {debt.payments.map((pay) => (
                      <li
                        key={pay.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[#4B5563] dark:text-[#D1D5DB]"
                      >
                        <span>
                          <span className="font-mono">{pay.reference_code}</span> ·{' '}
                          {pay.method.replace(/_/g, ' ')} ·{' '}
                          <span
                            className={
                              pay.status === 'paid'
                                ? 'text-[#0D6E52] dark:text-[#2CA580]'
                                : 'text-[#B45309] dark:text-[#FBBF24]'
                            }
                          >
                            {pay.status.replace(/_/g, ' ')}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatRWF(pay.amount_rwf, language)} ·{' '}
                          {formatDate(pay.created_at, language)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(payingDebt)}
        onClose={() => setPayingDebt(null)}
        title={t('cust.debts.submitPayment')}
        description={
          payingDebt
            ? `${payingDebt.reference_code} · Outstanding ${formatRWF(payingDebt.outstanding_balance_rwf, language)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPayingDebt(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={submitting}
              onClick={(e) => void handleSubmitPayment(e)}
            >
              {submitting ? t('common.saving') : t('cust.debts.submitPayment')}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmitPayment} className="space-y-3 text-sm">
          <p className="rounded-lg bg-[#F7F7F8] p-3 text-xs text-[#4B5563] dark:bg-[#131416] dark:text-[#9CA3AF]">
            Repayments are always recorded as <strong>awaiting confirmation</strong> until verified
            by the merchant or payment callback. Your balance does not decrease immediately.
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Amount (RWF)
            </label>
            <input
              type="number"
              min="1"
              max={payingDebt?.outstanding_balance_rwf ?? undefined}
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono dark:border-[#272A30] dark:bg-[#131416]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Method
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
            >
              <option value="mtn_momo">MTN MoMo</option>
              <option value="airtel_money">Airtel Money</option>
              <option value="manual_bank">Manual Bank Transfer</option>
              <option value="manual_cash">Cash</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Phone number (optional)
            </label>
            <input
              type="tel"
              value={payerPhone}
              onChange={(e) => setPayerPhone(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-[#272A30] dark:bg-[#131416]"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
