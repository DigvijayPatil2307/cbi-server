const businessDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function todayAtStore(now = new Date()) {
  const parts = businessDate.formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return [value('year'), value('month'), value('day')].join('-');
}
