import type { Language } from '../types/domain';

export function formatRWF(amount: number, language: Language = 'en'): string {
  const formatted = new Intl.NumberFormat(language === 'rw' ? 'rw-RW' : 'en-RW', {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${formatted} RWF`;
}

export function formatDate(isoDate: string, language: Language = 'en'): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat(language === 'rw' ? 'rw-RW' : 'en-RW', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ED';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
