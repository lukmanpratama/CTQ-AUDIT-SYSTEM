// Dates on the dashboards read the same everywhere, in Indonesian: "15 Okt 2026".
// The API sends days as "15 Oct 2026" and weeks as "Oct 2026 W 3" (CAP data: "W3 Oct").
// Those strings stay the keys used for filtering; only what is shown goes through here.

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const monthId = (english: string) => MONTHS_ID[MONTHS_EN.indexOf(english.slice(0, 3).toLowerCase())] ?? english;

export function formatDate(value?: string | number | Date | null): string {
    if (value === null || value === undefined || value === '') return '';
    // A bare YYYY-MM-DD is a calendar day: read it as local time, not as midnight UTC
    const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00`)
        : new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return `${date.getDate()} ${MONTHS_ID[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateRange(start?: string, end?: string): string {
    return `${start ? formatDate(start) : 'Awal'} – ${end ? formatDate(end) : 'Akhir'}`;
}

/** "Oct 2026 W 3" -> "W3 Okt 2026", "W3 Oct" -> "W3 Okt". Anything else is returned unchanged. */
export function formatWeek(label?: string | null): string {
    const text = String(label ?? '');
    const full = text.match(/^([a-z]+)\s+(\d{4})\s+W\s*(\d)$/i);
    if (full) return `W${full[3]} ${monthId(full[1])} ${full[2]}`;
    const short = text.match(/^W\s*(\d)\s+([a-z]+)$/i);
    if (short) return `W${short[1]} ${monthId(short[2])}`;
    return text;
}
