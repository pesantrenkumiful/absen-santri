export function formatPhoneForWa(raw?: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function normalizeAdminWa(raw?: string): string {
  return (raw || '')
    .replace(/[^+0-9\s-]/g, '')
    .trim()
    .slice(0, 25);
}

export function isValidSingleWaNumber(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true; // Optional when empty
  if (!/^[+0-9\s-]{0,25}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/[^0-9]/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

export function buildWaUrl(rawPhone?: string, message?: string): string {
  const waPhone = formatPhoneForWa(rawPhone);
  const encoded = message ? encodeURIComponent(message) : '';
  if (waPhone && encoded) return `https://wa.me/${waPhone}?text=${encoded}`;
  if (waPhone) return `https://wa.me/${waPhone}`;
  if (encoded) return `https://wa.me/?text=${encoded}`;
  return 'https://wa.me/';
}
