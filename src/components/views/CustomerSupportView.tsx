import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  LifeBuoy,
  Mail,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  createSupportRequest,
  listCustomerOrders,
  listSupportRequests,
} from '../../lib/customerApi';
import { formatDate } from '../../lib/format';
import type { CustomerOrderRecord, SupportRequestRecord } from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

const FAQS = [
  {
    qEn: 'How are Mobile Money payments verified?',
    aEn: 'MTN MoMo and Airtel Money orders remain awaiting confirmation until verified by an authorized callback or manual reconciliation. E-Duka never marks unverified payments as paid.',
    qRw: 'Ubwishyu bwa Mobile Money bugenzurwa bute?',
    aRw: 'Ubwishyu bwa MTN MoMo na Airtel Money buguma butegereje kwemezwa kugeza bwemejwe na seriveri cyangwa umukozi ubifitiye uburenganzira.',
  },
  {
    qEn: 'Can I cancel my order after checkout?',
    aEn: 'Yes. Orders in pending payment or confirmed status can be cancelled directly from My Orders, which automatically restores reserved stock.',
    qRw: 'Nashobora guhagarika itumiza ryanjye?',
    aRw: 'Yego. Ibitumizwa biri muri pending payment cyangwa confirmed bishobora guhagarikwa muri Ibyo Natumije, stock igasubizwa ako kanya.',
  },
  {
    qEn: 'What is the difference between Official Store and merchant products?',
    aEn: 'E-Duka Official Store items are stocked and fulfilled directly by E-Duka. Merchant items are sold by approved independent businesses across Rwanda.',
    qRw: 'Ni irihe tandukaniro hagati ya Official Store n’abacuruzi?',
    aRw: 'Ibicuruzwa bya E-Duka Official Store bitangwa na E-Duka ubwayo. Ibindi bicuruzwa bitangwa n’abacuruzi bemewe mu Rwanda.',
  },
  {
    qEn: 'How do Adeniwe customer debts work?',
    aEn: 'Debt balances linked to your account are managed by the merchant. You can submit partial or full repayments as awaiting confirmation with your reference code.',
    qRw: 'Amadeni ya Adeniwe akora ate?',
    aRw: 'Umubare w’ideni ucungwa n’umucuruzi. Ushobora kohereza ubwishyu buguma butegereje kwemezwa.',
  },
];

export function CustomerSupportView() {
  const { authSession, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [requests, setRequests] = useState<SupportRequestRecord[]>([]);
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const [category, setCategory] = useState<SupportRequestRecord['category']>('general');
  const [orderId, setOrderId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const [reqRes, ordRes] = await Promise.all([
      listSupportRequests(accessToken),
      listCustomerOrders(accessToken),
    ]);
    if (reqRes.error) setError(reqRes.error);
    setRequests(reqRes.data?.requests ?? []);
    setOrders(ordRes.data?.orders ?? []);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const res = await createSupportRequest(accessToken, {
      category,
      subject: subject.trim(),
      message: message.trim(),
      orderId: orderId || undefined,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to submit support request.');
      return;
    }
    setSubject('');
    setMessage('');
    setOrderId('');
    setNotice(`Support ticket ${res.data.request.ticket_number} submitted.`);
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('cust.support.title')}
        description={t('cust.support.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Submit ticket form */}
          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Submit a support request
            </h2>
            <form onSubmit={handleSubmit} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as SupportRequestRecord['category'])
                    }
                    className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                  >
                    <option value="general">General inquiry</option>
                    <option value="order_complaint">Order complaint</option>
                    <option value="payment">Payment issue</option>
                    <option value="delivery">Delivery issue</option>
                    <option value="account">Account help</option>
                    <option value="merchant_report">Report a merchant</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                    Related order (optional)
                  </label>
                  <select
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                  >
                    <option value="">None</option>
                    {orders.map((ord) => (
                      <option key={ord.id} value={ord.id}>
                        {ord.order_number}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of your issue"
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                  Message
                </label>
                <textarea
                  rows={4}
                  required
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe the issue and include any helpful details."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-[#272A30] dark:bg-[#131416]"
                />
              </div>

              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting ? t('common.saving') : t('cust.support.submit')}
              </Button>
            </form>
          </Card>

          {/* Ticket History */}
          <Card padding="none">
            <div className="border-b border-[#E5E7EB] px-5 py-3.5 text-sm font-semibold text-[#111827] dark:border-[#272A30] dark:text-[#F3F4F6]">
              Your requests ({requests.length})
            </div>
            {loading ? (
              <p className="px-5 py-10 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                {t('common.loading')}
              </p>
            ) : requests.length === 0 ? (
              <EmptyState
                icon={<LifeBuoy className="h-5 w-5" />}
                title={t('cust.support.emptyTitle')}
                description={t('cust.support.emptyDesc')}
              />
            ) : (
              <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                {requests.map((req) => (
                  <li key={req.id} className="space-y-1.5 px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {req.ticket_number}
                      </span>
                      <span className="text-xs font-medium capitalize text-[#0D6E52] dark:text-[#2CA580]">
                        {req.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{req.subject}</p>
                    <p className="text-xs text-[#4B5563] dark:text-[#9CA3AF]">{req.message}</p>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                      {req.category.replace(/_/g, ' ')} · {formatDate(req.created_at, language)}
                    </p>
                    {req.admin_response && (
                      <div className="mt-2 rounded-lg bg-[#F7F7F8] p-3 text-xs text-[#374151] dark:bg-[#131416] dark:text-[#D1D5DB]">
                        <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          Support response
                        </p>
                        <p className="mt-0.5">{req.admin_response}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-6 lg:col-span-5">
          <Card className="space-y-3 text-sm">
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Contact E-Duka
            </h2>
            <p className="flex items-center gap-2 text-xs text-[#4B5563] dark:text-[#9CA3AF]">
              <Mail className="h-4 w-4 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
              support@eduka.rw
            </p>
            <p className="flex items-center gap-2 text-xs text-[#4B5563] dark:text-[#9CA3AF]">
              <Phone className="h-4 w-4 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
              Kigali, Rwanda · Mon–Sat 08:00–19:00 EAT
            </p>
          </Card>

          <Card padding="none">
            <div className="border-b border-[#E5E7EB] px-5 py-3.5 text-sm font-semibold text-[#111827] dark:border-[#272A30] dark:text-[#F3F4F6]">
              Frequently asked questions
            </div>
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
              {FAQS.map((faq, idx) => (
                <div key={idx} className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
                  >
                    <span>{language === 'rw' ? faq.qRw : faq.qEn}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#6B7280] transition-transform ${
                        openFaq === idx ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {openFaq === idx && (
                    <p className="mt-2 text-xs leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                      {language === 'rw' ? faq.aRw : faq.aEn}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
