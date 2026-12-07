'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Bar, BarChart, Cell, ComposedChart, CartesianGrid, LabelList, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { passRateScale, zeroBasedScale } from '../../../lib/chart-scale';
import { apiClient } from '../../../lib/api-client';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { modelLabel } from '../../../lib/model-label';
import { formatAxisRate, formatRate } from '../../../lib/format-rate';
import { formatDate } from '../../../lib/format-date';
import { CHART_FONT, COLOR, TOOLTIP_STYLE } from '../../../lib/dashboard-theme';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';
import { DateInput, FilterSelect } from './DashboardHeader';

type Rank = { name: string; qtyDefect: number; qtyChecking: number; count: number };
type Trend = { date: string; qtyChecking: number; qtyDefect: number };
type Overview = {
    rqc: {
        summary: { inspections: number; processes: number; defectProcesses: number; qtyChecking: number; qtyDefect: number; capCount: number; iaCount: number; processStatus: { ok: number; ia: number; cap: number } };
        trend: Trend[];
        top: Record<'usp' | 'ctq' | 'factory' | 'model' | 'process' | 'area' | 'cell' | 'defect', Rank[]>;
    };
    tqc: {
        summary: { records: number; defectRows: number; qtyChecking: number; qtyDefect: number };
        trend: Trend[];
        top: Record<'usp' | 'ctq' | 'model' | 'module' | 'cell' | 'defect', Rank[]>;
    };
};
type Source = 'all' | 'rqc' | 'tqc';
type Row = Rank & { sources: ('RQC' | 'TQC')[] };

/**
 * Drill-down levels, in the order they narrow the data down: model, cell, area, process, defect,
 * then the rest. A value clicked in a ranking, donut or bar becomes a filter of the whole page (the
 * API applies them all together); the Model dropdown is the same filter as `model`.
 */
type DrillKey = 'model' | 'cell' | 'area' | 'process' | 'defect' | 'factory' | 'ctq' | 'usp';
const DRILL: { key: DrillKey; label: string }[] = [
    { key: 'model', label: 'Model' },
    { key: 'cell', label: 'Cell' },
    { key: 'area', label: 'Area / Module' },
    { key: 'process', label: 'Process' },
    { key: 'defect', label: 'Defect' },
    { key: 'factory', label: 'Factory' },
    { key: 'ctq', label: 'CTQ' },
    { key: 'usp', label: 'USP' },
];
const NO_DRILL: Record<DrillKey, string> = { model: '', cell: '', area: '', process: '', defect: '', factory: '', ctq: '', usp: '' };
type Filters = { modelId: string; startDate: string; endDate: string } & Record<DrillKey, string>;

/**
 * One ranking card, in drill-down order. `share`: the rate is the item's defects over everything
 * checked (a USP, CTQ or defect has no checking of its own); otherwise over the item's own checking.
 */
const RANKINGS: { title: string; drill: DrillKey; rqc?: keyof Overview['rqc']['top']; tqc?: keyof Overview['tqc']['top']; share: boolean; note?: string; upper?: boolean }[] = [
    { title: 'Top Model', drill: 'model', rqc: 'model', tqc: 'model', share: false },
    { title: 'Top Cell', drill: 'cell', rqc: 'cell', tqc: 'cell', share: false },
    { title: 'Top Area / Module', drill: 'area', rqc: 'area', tqc: 'module', share: false },
    { title: 'Top Process', drill: 'process', rqc: 'process', share: false, note: 'RQC' },
    { title: 'Top Defect', drill: 'defect', rqc: 'defect', tqc: 'defect', share: true },
    { title: 'Top Factory', drill: 'factory', rqc: 'factory', share: false, note: 'RQC' },
    { title: 'Top CTQ', drill: 'ctq', rqc: 'ctq', tqc: 'ctq', share: true, upper: true },
    { title: 'Top USP', drill: 'usp', rqc: 'usp', tqc: 'usp', share: true },
];

const TOP_N = 10;
const rate = (defect: number, checking: number) => (checking > 0 ? (defect / checking) * 100 : 0);
const num = (n: number) => Math.round(n).toLocaleString('id-ID');
/** A source's rate, or '-' when it checked nothing */
const srcRate = (defect: number, checking: number, pass = false) =>
    checking > 0 ? formatRate(pass ? 100 - rate(defect, checking) : rate(defect, checking)) : '-';

/** `upper`: names in capitals (RQC writes a CTQ "Appearance", TQC "APPEARANCE") */
function mergeRanks(lists: { list: Rank[]; source: 'RQC' | 'TQC' }[], totalChecking: number | null, upper = false): Row[] {
    const map = new Map<string, Row>();
    for (const { list, source } of lists) {
        for (const r of list) {
            const key = r.name.toUpperCase();
            const row = map.get(key) ?? { name: upper ? key : r.name, qtyDefect: 0, qtyChecking: 0, count: 0, sources: [] };
            row.qtyDefect += r.qtyDefect;
            row.qtyChecking += r.qtyChecking;
            row.count += r.count;
            if (!row.sources.includes(source)) row.sources.push(source);
            map.set(key, row);
        }
    }
    const rows = [...map.values()];
    if (totalChecking !== null) rows.forEach(r => { r.qtyChecking = totalChecking; });
    return rows.sort((a, b) => b.qtyDefect - a.qtyDefect || rate(b.qtyDefect, b.qtyChecking) - rate(a.qtyDefect, a.qtyChecking) || a.name.localeCompare(b.name));
}

export function AnalyticsClient() {
    const [models, setModels] = useState<any[]>([]);
    const [filters, setFilters] = useState<Filters>({ modelId: 'All', startDate: '', endDate: '', ...NO_DRILL });
    const [source, setSource] = useState<Source>('all');
    const [data, setData] = useState<Overview | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const { refreshKey, isBackgroundRefresh } = useDataRefresh();

    useEffect(() => {
        // Every Setup CTQ model: TQC data reaches a model by its name, also without RQC inspections
        apiClient.get<any[]>('/ctq-setup/models')
            .then(res => setModels([...(res || [])].sort((a, b) => modelLabel(a).localeCompare(modelLabel(b)))))
            .catch(console.error);
    }, []);

    useEffect(() => {
        const background = isBackgroundRefresh();
        let cancelled = false;
        if (!background) setLoading(true);
        const q = new URLSearchParams();
        if (filters.modelId !== 'All') q.append('modelId', filters.modelId);
        if (filters.startDate) q.append('startDate', filters.startDate);
        if (filters.endDate) q.append('endDate', filters.endDate);
        for (const { key } of DRILL) if (filters[key]) q.append(key, filters[key]);
        apiClient.get<Overview>(`/analytics/overview?${q.toString()}`)
            .then(res => { if (!cancelled) { setData(res); setError(''); } })
            .catch(err => { if (!cancelled) setError(err?.message || 'Gagal memuat data analytics'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters, refreshKey]);

    const useRqc = source !== 'tqc';
    const useTqc = source !== 'rqc';

    const totals = useMemo(() => {
        if (!data) return null;
        const r = data.rqc.summary, t = data.tqc.summary;
        const qtyChecking = (useRqc ? r.qtyChecking : 0) + (useTqc ? t.qtyChecking : 0);
        const qtyDefect = (useRqc ? r.qtyDefect : 0) + (useTqc ? t.qtyDefect : 0);
        const defectRate = rate(qtyDefect, qtyChecking);
        return { qtyChecking, qtyDefect, defectRate, passRate: qtyChecking > 0 ? 100 - defectRate : 0 };
    }, [data, useRqc, useTqc]);

    const trend = useMemo(() => {
        if (!data) return [];
        const map = new Map<string, any>();
        // One row per day with each source's defect rate and pass rate (no pass rate on a day nothing was checked)
        const put = (list: Trend[], key: 'rqc' | 'tqc') => list.forEach(t => {
            const row = map.get(t.date) ?? { date: t.date };
            row[`${key}DefectRate`] = rate(t.qtyDefect, t.qtyChecking);
            row[`${key}PassRate`] = t.qtyChecking > 0 ? 100 - rate(t.qtyDefect, t.qtyChecking) : null;
            map.set(t.date, row);
        });
        if (useRqc) put(data.rqc.trend, 'rqc');
        if (useTqc) put(data.tqc.trend, 'tqc');
        return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    }, [data, useRqc, useTqc]);

    const rankings = useMemo(() => {
        if (!data || !totals) return [];
        return RANKINGS
            .filter(k => (useRqc && k.rqc) || (useTqc && k.tqc))
            .map(k => {
                const lists: { list: Rank[]; source: 'RQC' | 'TQC' }[] = [];
                if (useRqc && k.rqc) lists.push({ list: data.rqc.top[k.rqc], source: 'RQC' });
                if (useTqc && k.tqc) lists.push({ list: data.tqc.top[k.tqc], source: 'TQC' });
                // A share is over everything checked by the sources the card draws from
                const shareBase = (useRqc && k.rqc ? data.rqc.summary.qtyChecking : 0) + (useTqc && k.tqc ? data.tqc.summary.qtyChecking : 0);
                return { ...k, rows: mergeRanks(lists, k.share ? shareBase : null, k.upper) };
            });
    }, [data, totals, useRqc, useTqc]);

    const byTitle = (title: string) => rankings.find(k => k.title === title)?.rows ?? [];
    const donuts = useMemo(() => {
        if (!data) return [];
        const list: DonutProps[] = [{ title: 'Defect per CTQ', slices: topSlices(byTitle('Top CTQ')), unit: 'defect', target: 'ctq' }];
        // Factory exists in RQC only
        if (source !== 'tqc') list.push({ title: 'Defect per Factory', slices: topSlices(byTitle('Top Factory')), unit: 'defect', target: 'factory', note: 'RQC' });
        if (source === 'all') list.push({
            title: 'Defect RQC vs TQC',
            slices: [
                { name: 'RQC', value: data.rqc.summary.qtyDefect, color: COLOR.gold },
                { name: 'TQC', value: data.tqc.summary.qtyDefect, color: COLOR.defect },
            ],
            unit: 'defect',
            target: 'source',
        });
        if (source !== 'tqc') {
            const ps = data.rqc.summary.processStatus;
            list.push({
                title: 'Status Process RQC',
                slices: [
                    { name: 'OK', value: ps.ok, color: COLOR.pass },
                    { name: 'Immediate Action', value: ps.ia, color: COLOR.gold },
                    { name: 'CAP', value: ps.cap, color: COLOR.defect },
                ],
                unit: 'process',
            });
        }
        return list;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data, rankings, source]);

    // The Model dropdown and a clicked model are one filter: `modelId`, or `model` (a name) for a TQC model Setup CTQ doesn't have
    const setFilter = (key: 'modelId' | 'startDate' | 'endDate', value: string) =>
        setFilters(prev => ({ ...prev, [key]: value, ...(key === 'modelId' && { model: '' }) }));
    const modelPicked = models.find(m => String(m.setupModelId) === filters.modelId);
    const drillValue = (key: DrillKey) => (key === 'model' ? (filters.modelId !== 'All' ? (modelPicked ? modelLabel(modelPicked) : filters.modelId) : filters.model) : filters[key]);
    const chips = DRILL.map(d => ({ ...d, value: drillValue(d.key) })).filter(c => c.value);
    /** Click a value to filter by it, click it again to lift the filter */
    const drillBy = (key: DrillKey, name: string) => setFilters(prev => {
        const same = (v: string) => v.toUpperCase() === name.toUpperCase();
        if (key === 'model') {
            const m = models.find(x => same(modelLabel(x)));
            if (m) return { ...prev, model: '', modelId: prev.modelId === String(m.setupModelId) ? 'All' : String(m.setupModelId) };
            return { ...prev, modelId: 'All', model: same(prev.model) ? '' : name };
        }
        return { ...prev, [key]: same(prev[key]) ? '' : name };
    });
    const lift = (key: DrillKey) => setFilters(prev => ({ ...prev, [key]: '', ...(key === 'model' && { modelId: 'All' }) }));
    const liftAll = () => setFilters(prev => ({ ...prev, modelId: 'All', ...NO_DRILL }));
    const pick = (target: DrillKey | 'source', name: string) => {
        if (target === 'source') setSource(name === 'RQC' ? 'rqc' : 'tqc');
        else drillBy(target, name);
    };
    const r = data?.rqc.summary;
    const t = data?.tqc.summary;
    // TQC has no factory or process, so with either picked none of it belongs to the selection
    const tqcSkipped = useTqc && (!!filters.factory || !!filters.process);
    /** One line per source shown, RQC gold and TQC red in both daily charts */
    const sourceLines = (metric: 'PassRate' | 'DefectRate') => [
        ...(useRqc ? [{ key: `rqc${metric}`, name: 'RQC', color: COLOR.gold }] : []),
        ...(useTqc && !tqcSkipped ? [{ key: `tqc${metric}`, name: 'TQC', color: COLOR.defect }] : []),
    ];
    const noTqc = !!data && useTqc && !tqcSkipped && (t?.records ?? 0) === 0;

    return (
        <div className="flex-1 min-h-screen">
            <div className="admin-sticky-head mb-4 flex flex-col gap-4">
                <div>
                    <h1 className="admin-page-title">Dashboard Analytics</h1>
                    <p className="admin-page-subtitle">Analisis kualitas RQC dan TQC: USP, CTQ, factory, model, process dan defect teratas, beserta pass rate dan defect rate</p>
                </div>
                <div className="admin-toolbar">
                    <div className="flex h-9 rounded-md border border-gray-300 bg-white p-0.5 text-xs font-medium" role="group" aria-label="Sumber data">
                        {([['all', 'RQC + TQC'], ['rqc', 'RQC'], ['tqc', 'TQC']] as [Source, string][]).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => setSource(value)}
                                aria-pressed={source === value}
                                className={`px-3 rounded transition-colors ${source === value ? 'bg-navy-700 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <FilterSelect
                        label="Model"
                        value={filters.modelId}
                        options={[{ value: 'All', label: 'All' }, ...models.map((m: any) => ({ value: m.setupModelId, label: modelLabel(m) }))]}
                        onChange={(v: string) => setFilter('modelId', v)}
                    />
                    <div className="flex items-center gap-2 ml-auto">
                        <DateInput label="Start" value={filters.startDate} onChange={(e: any) => setFilter('startDate', e.target.value)} />
                        <span className="text-gray-400">-</span>
                        <DateInput label="End" value={filters.endDate} onChange={(e: any) => setFilter('endDate', e.target.value)} />
                    </div>
                </div>
                {chips.length === 0 ? (
                    <p className="text-[11px] text-gray-500">Klik irisan donut, batang grafik, atau baris ranking untuk memfilter seluruh dashboard (drill-down).</p>
                ) : (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filter aktif">
                        <span className="font-semibold text-gray-500">Filter aktif:</span>
                        {chips.map(c => (
                            <span key={c.key} className="inline-flex max-w-full items-center gap-1 rounded-full bg-navy-700 py-0.5 pl-2.5 pr-1 text-white">
                                <span className="text-white/70">{c.label}:</span>
                                <span className="truncate font-medium" title={c.value}>{c.value}</span>
                                <button
                                    type="button"
                                    onClick={() => lift(c.key)}
                                    aria-label={`Hapus filter ${c.label} ${c.value}`}
                                    title="Hapus filter"
                                    className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/20"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            </span>
                        ))}
                        <button type="button" onClick={liftAll} className="ml-1 font-medium text-navy-700 underline underline-offset-2 hover:text-navy-500">Hapus semua</button>
                    </div>
                )}
            </div>

            {loading && !data ? (
                <EmptyState className="py-20">Memuat data analytics...</EmptyState>
            ) : error ? (
                <EmptyState className="py-20 text-danger">{error}</EmptyState>
            ) : data && totals && (
                <div className={`flex flex-col gap-3 transition-opacity ${loading ? 'pointer-events-none opacity-60' : ''}`} aria-busy={loading}>
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
                        <Kpi label={source === 'tqc' ? 'TQC Records' : 'Total Inspection'}
                            value={num(source === 'tqc' ? t!.records : r!.inspections)}
                            sub={source === 'all' ? `TQC ${num(t!.records)} records` : undefined} />
                        <Kpi label="Qty Checking" value={num(totals.qtyChecking)}
                            sub={source === 'all' ? `RQC ${num(r!.qtyChecking)} · TQC ${num(t!.qtyChecking)}` : undefined} />
                        <Kpi label="Qty Defect" value={num(totals.qtyDefect)} tone="defect"
                            sub={source === 'all' ? `RQC ${num(r!.qtyDefect)} · TQC ${num(t!.qtyDefect)}` : undefined} />
                        <Kpi label="Pass Rate" value={totals.qtyChecking > 0 ? formatRate(totals.passRate) : '-'} tone="pass"
                            sub={source === 'all' ? `RQC ${srcRate(r!.qtyDefect, r!.qtyChecking, true)} · TQC ${srcRate(t!.qtyDefect, t!.qtyChecking, true)}` : undefined} />
                        <Kpi label="Defect Rate" value={totals.qtyChecking > 0 ? formatRate(totals.defectRate) : '-'} tone="defect"
                            sub={source === 'all' ? `RQC ${srcRate(r!.qtyDefect, r!.qtyChecking)} · TQC ${srcRate(t!.qtyDefect, t!.qtyChecking)}` : undefined} />
                        {source === 'tqc'
                            ? <Kpi label="Defect Records" value={num(t!.defectRows)} />
                            : <Kpi label="CAP / Immediate Action" value={`${num(r!.capCount)} / ${num(r!.iaCount)}`} sub={`${num(r!.defectProcesses)} dari ${num(r!.processes)} process ada defect`} />}
                    </div>

                    {noTqc && (
                        <p className="text-xs text-gray-500">Belum ada data TQC pada periode dan filter ini.</p>
                    )}
                    {tqcSkipped && (
                        <p className="text-xs text-gold-800">Factory dan Process hanya ada pada data RQC, jadi data TQC tidak ikut dihitung selama filter itu aktif.</p>
                    )}

                    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${donuts.length > 3 ? 'xl:grid-cols-4' : donuts.length === 3 ? 'xl:grid-cols-3' : ''}`}>
                        {donuts.map(d => (
                            <DonutCard
                                key={d.title}
                                {...d}
                                active={d.target && d.target !== 'source' ? drillValue(d.target) : ''}
                                onPick={d.target ? (name => pick(d.target!, name)) : undefined}
                            />
                        ))}
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        <TrendChart title="Pass Rate Harian" variant="pass" data={trend} lines={sourceLines('PassRate')} />
                        <TrendChart title="Defect Rate Harian" variant="defect" data={trend} lines={sourceLines('DefectRate')} />
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        <ParetoChart rows={byTitle('Top Defect')} onPick={name => drillBy('defect', name)} />
                        <RateBarChart rankings={rankings.filter(k => !k.share)} onPick={drillBy} />
                    </div>

                    <h2 className="mt-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Ranking: model › cell › area › process › defect</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-4 gap-3">
                        {rankings.map(k => (
                            <RankCard
                                key={k.title}
                                title={k.title}
                                note={k.note}
                                rows={k.rows}
                                share={k.share}
                                showSource={source === 'all'}
                                active={drillValue(k.drill)}
                                onPick={name => drillBy(k.drill, name)}
                            />
                        ))}
                    </div>
                    <p className="text-[11px] text-gray-500">
                        Klik baris, irisan atau batang untuk memfilter seluruh halaman; klik lagi atau pakai x pada filter aktif untuk melepasnya. Semua defect TQC dihitung. USP TQC diambil dari Setup CTQ TQC, CTQ TQC dari CTQ Type per Defect. Rate USP, CTQ dan Defect adalah qty defect dibagi seluruh qty checking;
                        rate Model, Factory, Process, Area dan Cell dibagi qty checking masing-masing.
                    </p>
                </div>
            )}
        </div>
    );
}

/** Slices of a category donut: navy / gold family, one per name; past 6 the rest become "Lainnya" */
const SLICE_COLORS = ['#0E2947', '#F5A623', '#34608F', '#93AECF', '#B47109', '#5C80AE'];
const OTHER_COLOR = '#D1D5DB';
const OTHER_NAME = 'Lainnya';
type Slice = { name: string; value: number; color: string };
/** `target`: what a click on a slice filters: a drill-down level, or the RQC / TQC source */
type DonutProps = { title: string; slices: Slice[]; unit: string; note?: string; target?: DrillKey | 'source' };

function topSlices(rows: Row[]): Slice[] {
    const withDefect = rows.filter(r => r.qtyDefect > 0);
    const head = withDefect.slice(0, SLICE_COLORS.length).map((r, i) => ({ name: r.name, value: r.qtyDefect, color: SLICE_COLORS[i] }));
    const rest = withDefect.slice(SLICE_COLORS.length).reduce((sum, r) => sum + r.qtyDefect, 0);
    return rest > 0 ? [...head, { name: OTHER_NAME, value: rest, color: OTHER_COLOR }] : head;
}

const DONUT_RADIUS = 54;

/**
 * Label of the hovered slice: a line from the ring to a box above (slice in the upper half) or
 * below (lower half) the donut, so nothing covers the total in the centre.
 */
function sliceCallout(p: any, unit: string, total: number) {
    const rad = Math.PI / 180;
    const sin = Math.sin(-p.midAngle * rad);
    const cos = Math.cos(-p.midAngle * rad);
    const up = sin < 0;
    const x0 = p.cx + p.outerRadius * cos, y0 = p.cy + p.outerRadius * sin;
    const x1 = p.cx + (p.outerRadius + 6) * cos, y1 = p.cy + (p.outerRadius + 6) * sin;
    const yLine = up ? p.cy - p.outerRadius - 12 : p.cy + p.outerRadius + 12;
    const name: string = p.name.length > 24 ? `${p.name.slice(0, 23)}…` : p.name;
    const detail = `${num(p.value)} ${unit} · ${formatRate(rate(p.value, total))}`;
    const w = Math.min(p.cx * 2 - 4, Math.max(name.length * 6.6, detail.length * 5.6) + 16);
    const h = 30;
    const bx = Math.min(Math.max(x1 - w / 2, 2), p.cx * 2 - w - 2);
    const by = up ? yLine - h : yLine;
    return (
        <g pointerEvents="none">
            <polyline points={`${x0},${y0} ${x1},${y1} ${x1},${yLine}`} fill="none" stroke={COLOR.label} strokeWidth={1} />
            <circle cx={x0} cy={y0} r={2} fill={COLOR.label} />
            <rect x={bx} y={by} width={w} height={h} rx={6} fill="#fff" stroke={COLOR.grid} />
            <text x={bx + w / 2} y={by + 12} textAnchor="middle" fontSize={11} fontWeight={600} fill={COLOR.navy}>{name}</text>
            <text x={bx + w / 2} y={by + 24} textAnchor="middle" fontSize={10} fill={COLOR.label}>{detail}</text>
        </g>
    );
}

/** A donut with the total in its centre and a legend of shares; slices and legend rows filter the page when `onPick` is given */
function DonutCard({ title, slices, unit, note, active = '', onPick }: DonutProps & { active?: string; onPick?: (name: string) => void }) {
    const total = slices.reduce((sum, x) => sum + x.value, 0);
    const [hover, setHover] = useState<number | null>(null);
    const pickable = (name: string) => !!onPick && name !== OTHER_NAME;
    return (
        <Panel title={title} action={note ? <span className="text-[11px] text-gray-400">{note}</span> : undefined}>
            {total === 0 ? <EmptyState>Tidak ada data</EmptyState> : (
                <div className="flex flex-col items-center gap-3">
                    <span className={`relative block h-[168px] w-full flex-shrink-0 [&_svg]:overflow-visible ${onPick ? '[&_.recharts-sector]:cursor-pointer' : ''}`}>
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={slices} dataKey="value" nameKey="name" innerRadius={DONUT_RADIUS - 15} outerRadius={DONUT_RADIUS} startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={1} isAnimationActive={false}
                                    labelLine={false}
                                    label={(p: any) => (p.index === hover ? sliceCallout(p, unit, total) : <g />)}
                                    onMouseEnter={(_: any, i: number) => setHover(i)}
                                    onMouseLeave={() => setHover(null)}
                                    onClick={(entry: any) => { if (entry?.name && pickable(entry.name)) onPick!(entry.name); }}
                                >
                                    {slices.map((x, i) => <Cell key={x.name} fill={x.color} fillOpacity={hover === null || hover === i ? 1 : 0.4} />)}
                                </Pie>
                            </PieChart>
                        </ResponsiveContainer>
                        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-lg font-bold tabular-nums text-navy-700">{num(total)}</span>
                            <span className="text-[10px] text-gray-500">{unit}</span>
                        </span>
                    </span>
                    <ul className="w-full space-y-0.5 text-xs">
                        {slices.map((x, i) => {
                            const content = (
                                <>
                                    <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: x.color }} />
                                    <span className="truncate text-gray-700" title={x.name}>{x.name}</span>
                                    <span className="ml-auto pl-1 tabular-nums font-semibold text-gray-900">{formatRate(rate(x.value, total))}</span>
                                </>
                            );
                            const isActive = !!active && x.name.toUpperCase() === active.toUpperCase();
                            return (
                                <li key={x.name} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                                    {pickable(x.name) ? (
                                        <button
                                            type="button"
                                            onClick={() => onPick!(x.name)}
                                            aria-pressed={isActive}
                                            title={isActive ? 'Klik untuk melepas filter' : `Filter dashboard: ${x.name}`}
                                            className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left transition-colors hover:bg-gray-100 ${isActive ? 'bg-navy-50 ring-1 ring-navy-200' : ''}`}
                                        >
                                            {content}
                                        </button>
                                    ) : (
                                        <div className="flex items-center gap-1.5 px-1 py-0.5">{content}</div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </Panel>
    );
}

/** Defects from most to least, with the running share: the few that make most of the defects */
function ParetoChart({ rows, onPick }: { rows: Row[]; onPick: (name: string) => void }) {
    const top = rows.filter(r => r.qtyDefect > 0).slice(0, TOP_N);
    const total = rows.reduce((sum, r) => sum + r.qtyDefect, 0);
    let running = 0;
    const data = top.map(r => {
        running += r.qtyDefect;
        return { name: r.name, qtyDefect: r.qtyDefect, cumulative: rate(running, total) };
    });
    const countAxis = zeroBasedScale(data.map(d => d.qtyDefect), { intervals: 4, integer: true });
    return (
        <Panel title="Pareto Defect">
            {data.length === 0 ? <EmptyState>Tidak ada defect pada periode ini</EmptyState> : (
                <div className="h-72 [&_.recharts-bar-rectangle]:cursor-pointer">
                    <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                            <CartesianGrid stroke={COLOR.grid} vertical={false} />
                            <XAxis dataKey="name" interval={0} angle={-30} textAnchor="end" height={70} tick={{ fontSize: 10, fill: COLOR.label }} stroke={COLOR.axis} />
                            <YAxis yAxisId="qty" domain={countAxis.domain} ticks={countAxis.ticks} allowDecimals={false} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} stroke={COLOR.axis} width={36} />
                            <YAxis yAxisId="pct" orientation="right" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={formatAxisRate} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} stroke={COLOR.axis} width={48} />
                            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any, n: any) => (n === 'Kumulatif' ? formatRate(Number(v)) : num(Number(v)))} />
                            <Legend wrapperStyle={{ fontSize: CHART_FONT }} />
                            <Bar yAxisId="qty" dataKey="qtyDefect" name="Qty Defect" fill={COLOR.navy} radius={[3, 3, 0, 0]} maxBarSize={40} isAnimationActive={false} onClick={(d: any) => { const name = d?.name ?? d?.payload?.name; if (name) onPick(name); }}>
                                <LabelList dataKey="qtyDefect" position="top" style={{ fontSize: 10, fill: COLOR.label }} />
                            </Bar>
                            <Line yAxisId="pct" type="linear" dataKey="cumulative" name="Kumulatif" stroke={COLOR.gold} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                        </ComposedChart>
                    </ResponsiveContainer>
                </div>
            )}
        </Panel>
    );
}

/** Defect rate per model / factory / process / area / cell, one dimension at a time */
function RateBarChart({ rankings, onPick }: { rankings: { title: string; drill: DrillKey; rows: Row[] }[]; onPick: (key: DrillKey, name: string) => void }) {
    const [picked, setPicked] = useState('Top Model');
    const current = rankings.find(k => k.title === picked) ?? rankings[0];
    const data = (current?.rows ?? [])
        .filter(r => r.qtyChecking > 0)
        .map(r => ({ name: r.name, defectRate: rate(r.qtyDefect, r.qtyChecking), qtyDefect: r.qtyDefect, qtyChecking: r.qtyChecking }))
        .sort((a, b) => b.defectRate - a.defectRate)
        .slice(0, TOP_N);
    const axis = zeroBasedScale(data.map(d => d.defectRate), { intervals: 4 });
    return (
        <Panel
            title="Defect Rate per Kategori"
            action={
                <div className="flex flex-wrap gap-1" role="group" aria-label="Kategori">
                    {rankings.map(k => (
                        <button
                            key={k.title}
                            type="button"
                            onClick={() => setPicked(k.title)}
                            aria-pressed={current?.title === k.title}
                            className={`h-7 px-2 rounded text-[11px] font-medium border transition-colors ${current?.title === k.title ? 'bg-navy-700 border-navy-700 text-white' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-100'}`}
                        >
                            {k.title.replace('Top ', '')}
                        </button>
                    ))}
                </div>
            }
        >
            {data.length === 0 ? <EmptyState>Tidak ada data</EmptyState> : (
                <div className="[&_.recharts-bar-rectangle]:cursor-pointer" style={{ height: Math.max(160, data.length * 30 + 30) }}>
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
                            <CartesianGrid stroke={COLOR.grid} horizontal={false} />
                            <XAxis type="number" domain={axis.domain} ticks={axis.ticks} tickFormatter={formatAxisRate} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} stroke={COLOR.axis} />
                            <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fill: COLOR.label }} stroke={COLOR.axis} tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
                            <Tooltip
                                contentStyle={TOOLTIP_STYLE}
                                formatter={(v: any, _n: any, item: any) => [`${formatRate(Number(v))} (${num(item.payload.qtyDefect)} / ${num(item.payload.qtyChecking)})`, 'Defect Rate']}
                            />
                            <Bar
                                dataKey="defectRate" fill={COLOR.defect} radius={[0, 3, 3, 0]} maxBarSize={20} isAnimationActive={false}
                                onClick={(d: any) => { const name = d?.name ?? d?.payload?.name; if (name && current) onPick(current.drill, name); }}
                            >
                                <LabelList dataKey="defectRate" position="right" formatter={(v: any) => formatRate(Number(v))} style={{ fontSize: 11, fill: COLOR.label }} />
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            )}
        </Panel>
    );
}

/** A daily line per source: the pass rate axis ends at 100%, the defect rate axis starts at 0 */
function TrendChart({ title, variant, data, lines }: { title: string; variant: 'pass' | 'defect'; data: any[]; lines: { key: string; name: string; color: string }[] }) {
    const values = data.flatMap(d => lines.map(l => d[l.key])).filter((v): v is number => typeof v === 'number');
    const axis = variant === 'pass' ? passRateScale(values) : zeroBasedScale(values, { intervals: 4 });
    return (
        <Panel title={title}>
            {data.length === 0 ? <EmptyState>Tidak ada data pada periode ini</EmptyState> : (
                <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                            <CartesianGrid stroke={COLOR.grid} vertical={false} />
                            <XAxis dataKey="date" tickFormatter={(d: string) => formatDate(d)} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} stroke={COLOR.axis} minTickGap={28} />
                            <YAxis
                                domain={axis.domain}
                                ticks={axis.ticks}
                                tickFormatter={formatAxisRate}
                                tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                                stroke={COLOR.axis}
                                width={60}
                            />
                            <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(d: any) => formatDate(d)} formatter={(v: any) => (v == null ? '-' : formatRate(Number(v)))} />
                            {lines.length > 1 && <Legend wrapperStyle={{ fontSize: CHART_FONT }} />}
                            {lines.map(l => (
                                <Line key={l.key} type="linear" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={data.length <= 31 ? { r: 2 } : false} connectNulls isAnimationActive={false} />
                            ))}
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            )}
        </Panel>
    );
}

const TONES = { neutral: 'text-navy-700', pass: 'text-success', defect: 'text-danger' };

function Kpi({ label, value, sub, tone = 'neutral' }: { label: string; value: string; sub?: string; tone?: keyof typeof TONES }) {
    return (
        <div className="rounded-lg border border-gray-200 bg-white p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${TONES[tone]}`}>{value}</div>
            {sub && <div className="mt-1 text-[11px] text-gray-500 tabular-nums truncate" title={sub}>{sub}</div>}
        </div>
    );
}

function RankCard({ title, note, rows, share, showSource, active, onPick }: {
    title: string; note?: string; rows: Row[]; share: boolean; showSource: boolean; active: string; onPick: (name: string) => void;
}) {
    const top = rows.slice(0, TOP_N);
    const max = Math.max(...top.map(r => r.qtyDefect), 1);
    return (
        <Panel
            title={title}
            action={<span className="text-[11px] text-gray-400">{note ? `${note} · ` : ''}{rows.length} item</span>}
        >
            {top.length === 0 ? <EmptyState>Tidak ada data</EmptyState> : (
                <table className="w-full table-fixed text-xs">
                    <thead>
                        <tr className="text-[10px] uppercase tracking-wide text-gray-400">
                            <th className="w-6 pb-1 text-left font-semibold">#</th>
                            <th className="pb-1 text-left font-semibold">Nama</th>
                            <th className="w-12 pb-1 text-right font-semibold">Defect</th>
                            <th className="w-14 pb-1 text-right font-semibold" title={share ? 'Qty defect dibagi seluruh qty checking' : 'Defect rate'}>{share ? 'Share' : 'Rate'}</th>
                            {!share && <th className="w-14 pb-1 text-right font-semibold">Pass</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {top.map((row, i) => {
                            const defectRate = rate(row.qtyDefect, row.qtyChecking);
                            const isActive = !!active && row.name.toUpperCase() === active.toUpperCase();
                            return (
                                <tr
                                    key={row.name}
                                    onClick={() => onPick(row.name)}
                                    className={`cursor-pointer border-t border-gray-100 align-top transition-colors hover:bg-gray-50 ${isActive ? 'bg-navy-50' : ''}`}
                                >
                                    <td className="py-1.5 pl-1 text-gray-400 tabular-nums">{i + 1}</td>
                                    <td className="py-1.5 pr-2 min-w-0 overflow-hidden">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <button
                                                type="button"
                                                aria-pressed={isActive}
                                                title={isActive ? 'Klik untuk melepas filter' : `Filter dashboard: ${row.name}`}
                                                className="min-w-0 truncate text-left font-medium text-gray-800 focus:outline-none focus-visible:underline"
                                            >
                                                {row.name}
                                            </button>
                                            {showSource && row.sources.map(s => (
                                                <span key={s} className={`flex-shrink-0 rounded px-1 text-[9px] font-semibold ${s === 'RQC' ? 'bg-gold-100 text-gold-800' : 'bg-red-50 text-red-700'}`}>{s}</span>
                                            ))}
                                        </div>
                                        <div className="mt-1 h-1 rounded-full bg-gray-100">
                                            <div className="h-1 rounded-full bg-navy-500" style={{ width: `${(row.qtyDefect / max) * 100}%` }} />
                                        </div>
                                    </td>
                                    <td className="py-1.5 text-right font-semibold tabular-nums text-gray-900">{num(row.qtyDefect)}</td>
                                    <td className="py-1.5 text-right tabular-nums text-danger">{formatRate(defectRate)}</td>
                                    {!share && <td className="py-1.5 text-right tabular-nums text-success">{row.qtyChecking > 0 ? formatRate(100 - defectRate) : '-'}</td>}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </Panel>
    );
}
