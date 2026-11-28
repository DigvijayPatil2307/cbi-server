export function recordCode(prefix: 'INV' | 'PUR', id: number, date: Date) {
  return prefix + '-' + date.getUTCFullYear() + '-' + String(id).padStart(5, '0');
}
