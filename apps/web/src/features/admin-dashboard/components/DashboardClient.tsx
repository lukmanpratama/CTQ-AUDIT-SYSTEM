'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileSpreadsheet, Monitor, Smartphone, Users } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { formatDate } from '../../../lib/format-date';
import { CHART_FONT, COLOR, TOOLTIP_STYLE } from '../../../lib/dashboard-theme';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';

type UserRow = { nik: string; name: string; role: string; page: string; mobile: boolean; since: string; lastSeen: string; active: boolean };
type RqcDay = { audits: number; processes: number; defects: number };
type TqcDay = { records: number; defects: number };
type Status = 'CAP' | 'IMMEDIATE_ACTION';
type Finding = {
    id: string; headerId: string; status: Status; defect: string; qtyDefect: number;
    model: string; factory: string; cell: string; area: string; process: string; inspector: string;
    date: string; createdAt: string; missing: string[];
};
type Recent = { type: 'audit' | 'finding' | 'followup' | 'tqc-import'; at: string; title: string; detail: string; user?: string; status?: Status; headerId?: string };
type Progress = { total: number; done: number };
type Overview = {
    generatedAt: string;
    users: UserRow[];
    activity: {
        today: string;
        rqc: { today: RqcDay; yesterday: RqcDay; perDay: (RqcDay & { date: string })[]; lastAt: string | null };
        tqc: { today: TqcDay; yesterday: TqcDay; perDay: (TqcDay & { date: string })[]; lastAt: string | null };
    };
    completion: { immediateAction: Progress; cap: Progress; today: Progress };
    actionRequired: { immediateActionOpen: number; capOpen: number; items: Finding[] };
    recent: Recent[];
};

/** Presence comes from heartbeats, which don't change the data version: ask again this often */
const REFRESH_MS = 30_000;
const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
/** Most specific first */
const PAGE_LABELS: [string, string][] = [
    ['/admin/dashboard', 'Dashboard Monitoring'],
    ['/admin/analytics', 'Dashboard Analytics'],
    ['/admin/master', 'Master Data'],
    ['/admin/inspections', 'Inspection Report'],
    ['/admin/setup-ctq', 'Setup CTQ RQC'],
    ['/admin/setup-tqc', 'Setup CTQ TQC'],
    ['/admin/tqc', 'TQC Report'],
    ['/admin/pos', 'Purchase Orders'],
    ['/admin', 'Admin'],
    ['/audit', 'Audit RQC'],
    ['/history', 'Riwayat Audit'],
    ['/dashboard-view', 'Dashboard View'],
    ['/model-dashboard', 'Model Dashboard'],
    ['/dashboard', 'Dashboard Inspektor'],
    ['/profile', 'Profil'],
];

const num = (n: number) => Math.round(n).toLocaleString('id-ID');
const clock = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const pageLabel = (path: string) => PAGE_LABELS.find(([p]) => path === p || path.startsWith(`${p}/`))?.[1] ?? (path || '-');
const roleLabel = (role: string) => (role === 'ADMIN' ? 'Admin' : role === 'RQC' ? 'Inspektor RQC' : role);
const dayLabel = (day: string) => {
    const d = new Date(`${day}T00:00:00`);
    return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`;
};
const statusLabel = (s?: Status) => (s === 'CAP' ? 'CAP' : 'Immediate Action');

/** "baru saja", "5 menit lalu", "3 jam lalu", else the date and time */
function timeAgo(iso: string | null | undefined) {
    if (!iso) return '-';
    const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
    if (minutes < 1) return 'baru saja';
    if (minutes < 60) return `${minutes} menit lalu`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} jam lalu`;
    return `${formatDate(iso)} ${clock(iso)}`;
}

const ageDays = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

/**
 * Dashboard Monitoring (operational): who uses the app, what came in today, how far the follow-ups
 * are, what still needs action and the latest activity. Quality figures live in Dashboard Analytics.
 */
export function DashboardClient() {
    const [data, setData] = useState<Overview | null>(null);
    const [error, setError] = useState('');
    const [tick, setTick] = useState(0);
    // Reload when someone adds / changes data
    const { refreshKey } = useDataRefresh();

    useEffect(() => {
        const timer = setInterval(() => { if (document.visibilityState === 'visible') setTick(n => n + 1); }, REFRESH_MS);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        let cancelled = false;
        apiClient.get<Overview>('/monitoring/overview')
            .then(res => { if (!cancelled) { setData(res); setError(''); } })
            .catch(err => { if (!cancelled) setError(err?.message || 'Gagal memuat data monitoring'); });
        return () => { cancelled = true; };
    }, [refreshKey, tick]);

    const active = data?.users.filter(u => u.active) ?? [];
    const admins = active.filter(u => u.role === 'ADMIN').length;
    const a = data?.activity;
    const ar = data?.actionRequired;

    return (
        <div className="flex-1 min-h-screen">
            <div className="admin-sticky-head mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="admin-page-title">Dashboard Monitoring</h1>
                        <span className="rounded-full bg-gold-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-gold-800">Operational</span>
                    </div>
                    <p className="admin-page-subtitle">Fokus pada aktivitas sistem dan pekerjaan yang membutuhkan perhatian.</p>
                </div>
                {data && <span className="text-[11px] text-gray-500">Diperbarui {clock(data.generatedAt)} · otomatis setiap 30 detik</span>}
            </div>

            {!data ? (
                <EmptyState className={`py-20 ${error ? 'text-danger' : ''}`}>{error || 'Memuat data monitoring...'}</EmptyState>
            ) : (
                <div className="flex flex-col gap-3">
                    {error && <p className="text-xs text-danger">{error}. Data di bawah dari pembaruan terakhir.</p>}

                    {/* The questions this page answers, one figure each */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                        <Kpi
                            icon={<Users className="h-4 w-4" />}
                            label="Pengguna Aktif"
                            value={num(active.length)}
                            sub={active.length > 0 ? `${admins} admin · ${active.length - admins} inspektor` : 'Tidak ada yang membuka aplikasi'}
                        />
                        <Kpi
                            icon={<ClipboardCheck className="h-4 w-4" />}
                            label="Inspeksi RQC Hari Ini"
                            value={num(a!.rqc.today.audits)}
                            sub={`${num(a!.rqc.today.processes)} process · ${num(a!.rqc.today.defects)} defect · kemarin ${num(a!.rqc.yesterday.audits)}`}
                        />
                        <Kpi
                            icon={<FileSpreadsheet className="h-4 w-4" />}
                            label="Inspeksi TQC Hari Ini"
                            value={num(a!.tqc.today.records)}
                            sub={`${num(a!.tqc.today.defects)} defect · import terakhir ${timeAgo(a!.tqc.lastAt)}`}
                        />
                        <Kpi
                            icon={<AlertTriangle className="h-4 w-4" />}
                            label="Immediate Action Belum Selesai"
                            value={num(ar!.immediateActionOpen)}
                            tone={ar!.immediateActionOpen > 0 ? 'alert' : 'ok'}
                            sub={`CAP belum selesai: ${num(ar!.capOpen)}`}
                        />
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
                        <ActiveUsers users={data.users} />
                        <div className="xl:col-span-2">
                            <InspectionActivity activity={data.activity} />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
                        <Completion completion={data.completion} />
                        <div className="xl:col-span-2">
                            <ActionRequired data={data.actionRequired} />
                        </div>
                    </div>

                    <RecentActivity items={data.recent} />
                </div>
            )}
        </div>
    );
}

const KPI_TONES = {
    neutral: { box: 'border-gray-200 bg-white', value: 'text-navy-700', icon: 'bg-navy-50 text-navy-700' },
    alert: { box: 'border-red-200 bg-red-50', value: 'text-danger', icon: 'bg-red-100 text-danger' },
    ok: { box: 'border-gray-200 bg-white', value: 'text-success', icon: 'bg-green-50 text-success' },
};

function Kpi({ icon, label, value, sub, tone = 'neutral' }: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: keyof typeof KPI_TONES }) {
    const t = KPI_TONES[tone];
    return (
        <div className={`rounded-lg border p-4 ${t.box}`}>
            <div className="flex items-center gap-2">
                <span className={`flex h-7 w-7 items-center justify-center rounded-md ${t.icon}`}>{icon}</span>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</span>
            </div>
            <div className={`mt-2 text-3xl font-semibold tabular-nums ${t.value}`}>{value}</div>
            {sub && <div className="mt-1 truncate text-[11px] text-gray-500 tabular-nums" title={sub}>{sub}</div>}
        </div>
    );
}

/** Who has the app open now, then who used it earlier today */
function ActiveUsers({ users }: { users: UserRow[] }) {
    const online = users.filter(u => u.active);
    const earlier = users.filter(u => !u.active);
    const row = (u: UserRow) => (
        <li key={u.nik} className="flex items-center gap-2.5 py-1.5">
            <span className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-navy-50 text-xs font-bold text-navy-700">
                {(u.name || u.nik).trim().charAt(0).toUpperCase()}
                <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${u.active ? 'bg-success' : 'bg-gray-300'}`} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-gray-900" title={`${u.name} (${u.nik})`}>{u.name || u.nik}</span>
                    <span className={`flex-shrink-0 rounded px-1 text-[9px] font-semibold ${u.role === 'ADMIN' ? 'bg-navy-100 text-navy-700' : 'bg-gold-100 text-gold-800'}`}>{roleLabel(u.role)}</span>
                </span>
                <span className="flex items-center gap-1 text-[11px] text-gray-500">
                    {u.mobile ? <Smartphone className="h-3 w-3 flex-shrink-0" aria-label="HP / tablet" /> : <Monitor className="h-3 w-3 flex-shrink-0" aria-label="Komputer" />}
                    <span className="truncate" title={u.page}>{pageLabel(u.page)}</span>
                </span>
            </span>
            <span className="flex-shrink-0 text-right text-[11px] tabular-nums text-gray-500">
                {u.active ? `sejak ${clock(u.since)}` : `terakhir ${clock(u.lastSeen)}`}
            </span>
        </li>
    );
    return (
        <Panel title="Pengguna Aktif" action={<span className="text-[11px] text-gray-400">{online.length} online</span>} className="h-full">
            {users.length === 0 ? (
                <EmptyState>Belum ada pengguna yang membuka aplikasi hari ini.</EmptyState>
            ) : (
                <div className="max-h-80 overflow-y-auto">
                    {online.length > 0 && <ul className="divide-y divide-gray-100">{online.map(row)}</ul>}
                    {earlier.length > 0 && (
                        <>
                            <div className="mt-2 border-t border-gray-100 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Aktif sebelumnya hari ini</div>
                            <ul className="divide-y divide-gray-100 opacity-70">{earlier.map(row)}</ul>
                        </>
                    )}
                </div>
            )}
            <p className="mt-2 text-[10px] text-gray-400">Online = halaman aplikasi terbuka dalam 2,5 menit terakhir.</p>
        </Panel>
    );
}

/** RQC audits and TQC records that came in per day, today highlighted */
function InspectionActivity({ activity }: { activity: Overview['activity'] }) {
    return (
        <Panel title="Aktivitas Inspeksi" action={<span className="text-[11px] text-gray-400">7 hari terakhir</span>} className="h-full">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <DayBars
                    title="RQC · audit masuk"
                    color={COLOR.gold}
                    today={activity.today}
                    rows={activity.rqc.perDay.map(d => ({ date: d.date, value: d.audits, note: `${num(d.processes)} process · ${num(d.defects)} defect` }))}
                    lastAt={activity.rqc.lastAt}
                />
                <DayBars
                    title="TQC · record masuk"
                    color={COLOR.defect}
                    today={activity.today}
                    rows={activity.tqc.perDay.map(d => ({ date: d.date, value: d.records, note: `${num(d.defects)} defect` }))}
                    lastAt={activity.tqc.lastAt}
                />
            </div>
        </Panel>
    );
}

function DayBars({ title, color, today, rows, lastAt }: { title: string; color: string; today: string; rows: { date: string; value: number; note: string }[]; lastAt: string | null }) {
    const todayRow = rows.find(r => r.date === today);
    return (
        <div className="flex flex-col">
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-gray-700">{title}</span>
                <span className="text-[11px] text-gray-500">hari ini <b className="text-sm tabular-nums text-gray-900">{num(todayRow?.value ?? 0)}</b></span>
            </div>
            <div className="mt-1 h-40">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rows} margin={{ top: 16, right: 4, bottom: 0, left: 4 }}>
                        <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: CHART_FONT - 1, fill: COLOR.label }} stroke={COLOR.axis} interval={0} />
                        <Tooltip
                            contentStyle={TOOLTIP_STYLE}
                            cursor={{ fill: COLOR.grid, opacity: 0.4 }}
                            labelFormatter={(d: any) => formatDate(d)}
                            formatter={(v: any, _n: any, item: any) => [`${num(Number(v))} (${item.payload.note})`, title.split(' · ')[1]]}
                        />
                        <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                            {rows.map(r => <Cell key={r.date} fill={color} fillOpacity={r.date === today ? 1 : 0.45} />)}
                            <LabelList dataKey="value" position="top" formatter={(v: any) => (Number(v) > 0 ? num(Number(v)) : '')} style={{ fontSize: 10, fill: COLOR.label }} />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <span className="mt-1 text-[11px] text-gray-500">Terakhir masuk: {lastAt ? `${formatDate(lastAt)} ${clock(lastAt)} (${timeAgo(lastAt)})` : '-'}</span>
        </div>
    );
}

/** How many findings have their follow-up filled in completely */
function Completion({ completion }: { completion: Overview['completion'] }) {
    const rows: { label: string; p: Progress }[] = [
        { label: 'Immediate Action', p: completion.immediateAction },
        { label: 'CAP', p: completion.cap },
        { label: 'Temuan hari ini', p: completion.today },
    ];
    return (
        <Panel title="Status Penyelesaian" className="h-full">
            <ul className="flex flex-col gap-4">
                {rows.map(({ label, p }) => {
                    const pct = p.total > 0 ? (p.done / p.total) * 100 : 0;
                    const open = p.total - p.done;
                    return (
                        <li key={label}>
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-semibold text-gray-800">{label}</span>
                                <span className="tabular-nums text-gray-600">
                                    {p.total > 0 ? <><b className="text-gray-900">{num(p.done)}</b> / {num(p.total)} selesai</> : 'Tidak ada temuan'}
                                </span>
                            </div>
                            <div className="mt-1.5 h-2 rounded-full bg-gray-100" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} selesai`}>
                                <div className={`h-2 rounded-full ${open > 0 ? 'bg-gold-500' : 'bg-success'}`} style={{ width: `${pct}%` }} />
                            </div>
                            <div className={`mt-1 text-[11px] tabular-nums ${open > 0 ? 'text-gold-800' : 'text-success'}`}>
                                {p.total === 0 ? '' : open > 0 ? `${num(open)} belum lengkap · ${Math.round(pct)}% selesai` : 'Semua lengkap'}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <p className="mt-auto pt-3 text-[10px] text-gray-400">
                Lengkap = foto defect, action plan (Immediate Action) atau root cause dan corrective (CAP), serta foto setelah action.
            </p>
        </Panel>
    );
}

/** Findings whose follow-up is not complete: CAP first, then the oldest */
function ActionRequired({ data }: { data: Overview['actionRequired'] }) {
    const total = data.immediateActionOpen + data.capOpen;
    return (
        <Panel
            title="Action Required"
            className="h-full"
            action={
                <span className="flex gap-1.5 text-[11px] font-semibold">
                    <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-yellow-800">IA {num(data.immediateActionOpen)}</span>
                    <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-800">CAP {num(data.capOpen)}</span>
                </span>
            }
        >
            {total === 0 ? (
                <EmptyState>
                    <span className="flex items-center gap-2 text-success"><CheckCircle2 className="h-5 w-5" /> Semua follow-up sudah lengkap</span>
                </EmptyState>
            ) : (
                <>
                    <ul className="max-h-[22rem] divide-y divide-gray-100 overflow-y-auto">
                        {data.items.map(i => (
                            <li key={i.id}>
                                <Link href={`/admin/inspections/${i.headerId}`} className="flex items-start gap-3 rounded px-1 py-2 hover:bg-gray-50" title="Buka audit ini di Inspection Report">
                                    <StatusBadge status={i.status} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-xs font-semibold text-gray-900">
                                            {i.defect} <span className="font-normal text-gray-500">({num(i.qtyDefect)})</span>
                                        </span>
                                        <span className="block truncate text-[11px] text-gray-600">
                                            {[i.model, [i.factory, i.cell].filter(Boolean).join(' / '), i.area, i.process].filter(Boolean).join(' · ')}
                                        </span>
                                        <span className="block truncate text-[11px] text-danger">Kurang: {i.missing.join(', ')}</span>
                                    </span>
                                    <span className="flex-shrink-0 text-right text-[11px] text-gray-500">
                                        <span className="block font-semibold text-gray-700">{ageDays(i.createdAt) === 0 ? 'hari ini' : `${ageDays(i.createdAt)} hari`}</span>
                                        <span className="block max-w-[9rem] truncate" title={i.inspector}>{i.inspector || '-'}</span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    {data.items.length < total && (
                        <p className="mt-2 text-[11px] text-gray-500">Menampilkan {data.items.length} dari {num(total)}. Sisanya ada di <Link href="/admin/inspections" className="font-medium text-navy-700 underline">Inspection Report</Link>.</p>
                    )}
                </>
            )}
        </Panel>
    );
}

function StatusBadge({ status }: { status: Status }) {
    return (
        <span className={`mt-0.5 flex-shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${status === 'CAP' ? 'border-red-200 bg-red-100 text-red-800' : 'border-yellow-300 bg-yellow-100 text-yellow-800'}`}>
            {status === 'CAP' ? 'CAP' : 'IA'}
        </span>
    );
}

const ACTIVITY_ICON: Record<Recent['type'], { icon: React.ReactNode; tone: string; label: string }> = {
    audit: { icon: <ClipboardCheck className="h-3.5 w-3.5" />, tone: 'bg-navy-50 text-navy-700', label: 'Audit' },
    finding: { icon: <AlertTriangle className="h-3.5 w-3.5" />, tone: 'bg-red-50 text-danger', label: 'Temuan' },
    followup: { icon: <CheckCircle2 className="h-3.5 w-3.5" />, tone: 'bg-green-50 text-success', label: 'Follow-up' },
    'tqc-import': { icon: <FileSpreadsheet className="h-3.5 w-3.5" />, tone: 'bg-gold-50 text-gold-800', label: 'TQC' },
};

/** Latest audits, findings, completed follow-ups and TQC imports */
function RecentActivity({ items }: { items: Recent[] }) {
    return (
        <Panel title="Aktivitas Terbaru">
            {items.length === 0 ? <EmptyState>Belum ada aktivitas</EmptyState> : (
                <ul className="gap-x-6 xl:columns-2">
                    {items.map((r, idx) => {
                        const kind = ACTIVITY_ICON[r.type];
                        const body = (
                            <>
                                <span className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${kind.tone}`} title={kind.label}>{kind.icon}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-semibold text-gray-900" title={r.title}>
                                        {r.title}
                                        {r.type === 'finding' && <span className={`ml-1.5 text-[10px] font-bold ${r.status === 'CAP' ? 'text-red-700' : 'text-yellow-700'}`}>{statusLabel(r.status)}</span>}
                                    </span>
                                    <span className="block truncate text-[11px] text-gray-500" title={r.detail}>{[r.detail, r.user].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="flex-shrink-0 text-[11px] tabular-nums text-gray-500" title={`${formatDate(r.at)} ${clock(r.at)}`}>{timeAgo(r.at)}</span>
                            </>
                        );
                        return (
                            <li key={`${r.type}-${r.at}-${idx}`} className="break-inside-avoid border-b border-gray-100">
                                {r.headerId ? (
                                    <Link href={`/admin/inspections/${r.headerId}`} className="flex items-start gap-2.5 rounded px-1 py-2 hover:bg-gray-50">{body}</Link>
                                ) : (
                                    <div className="flex items-start gap-2.5 px-1 py-2">{body}</div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </Panel>
    );
}
