'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../../lib/api-client';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, ReferenceLine, LabelList, Tooltip } from 'recharts';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { formatAxisRate, formatRate } from '../../../lib/format-rate';
import { formatDate } from '../../../lib/format-date';
import { DAILY_DEFECT_LIMIT, scaleWithLimits } from '../../../lib/chart-scale';
import { limitTag, OffScaleLimits } from '../../../components/charts/LimitLine';
import { ScrollableChart } from '../../../components/charts/ScrollableChart';
import { PassRateTrendChart } from '../../../components/charts/PassRateTrendChart';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter, FilterChip, Tabs } from '../../../components/dashboard/Filters';
import { EmptyState, Panel, StatTile } from '../../../components/dashboard/Panel';
import { CHART_FONT, COLOR, TOOLTIP_STYLE } from '../../../lib/dashboard-theme';

// Per-defect rates are tiny (e.g. 7 / 10.560 = 0,0663%), so they are shown with up to 4 decimals
// instead of being rounded to 2; that way the bars add up to the TQC Defect Rate CTQ.
const formatDefectRate = (v: any) =>
    `${Number(v || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;

export function TqcEolClient({ searchParams }: { searchParams: any }) {
    const router = useRouter();
    const modelId = searchParams?.modelId;

    const [activeTab, setActiveTab] = useState<string>('');
    const [tabs, setTabs] = useState<string[]>([]);
    const [loadingTabs, setLoadingTabs] = useState<boolean>(true);

    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const [tqcData, setTqcData] = useState<any>(null);
    const [loadingData, setLoadingData] = useState(false);
    // Shown instead of "loading" when the API could not be reached, so the page doesn't wait forever
    const [loadError, setLoadError] = useState(false);

    // Cross filter: clicking a day dims the other days on the Pass Rate chart (like Summary)
    // and filters the donut, defect rate, Defect CTQ chart and totals to that day.
    const [activeDay, setActiveDay] = useState<{ isoDate: string; label: string } | null>(null);
    const [dayData, setDayData] = useState<any>(null);

    useEffect(() => {
        if (!modelId) return;

        const fetchTabs = async () => {
            setLoadingTabs(true);
            try {
                // Fetch minimum data to get available tabs irrespective of current cell
                const res = await apiClient.get<any>(`/rqc/tqc-eol-summary?modelId=${modelId}`);
                const found: string[] = res?.tabs || [];
                setTabs(found);
                setLoadError(false);
                if (found.length > 0) {
                    setActiveTab(found[0]);
                } else {
                    // No TQC data for this model: no cell to pick, so this (empty) summary is all there is
                    setTqcData(res || {});
                }
            } catch (error) {
                console.error("Failed to fetch tabs:", error);
                setLoadError(true);
            } finally {
                setLoadingTabs(false);
            }
        };

        fetchTabs();
    }, [modelId]);

    // Reload when someone adds / changes data, keeping the current view on screen
    // (one hook per effect: each remembers which change it already handled)
    const dataRefresh = useDataRefresh();
    const dayRefresh = useDataRefresh();
    useEffect(() => {
        if (!modelId || !activeTab) return;

        const background = dataRefresh.isBackgroundRefresh();
        const fetchData = async () => {
            if (!background) setLoadingData(true);
            try {
                let url = `/rqc/tqc-eol-summary?modelId=${modelId}&cell=${activeTab}`;
                if (startDate) url += `&startDate=${startDate}`;
                if (endDate) url += `&endDate=${endDate}`;

                const res = await apiClient.get<any>(url);
                setTqcData(res);
                setLoadError(false);
            } catch (error) {
                console.error("Failed to fetch TQC data:", error);
                if (!background) setLoadError(true);
            } finally {
                setLoadingData(false);
            }
        };

        fetchData();
        setActiveDay(null);
    }, [modelId, activeTab, startDate, endDate, dataRefresh.refreshKey]);

    useEffect(() => {
        if (!modelId || !activeTab || !activeDay) {
            setDayData(null);
            return;
        }
        let cancelled = false;
        const background = dayRefresh.isBackgroundRefresh();
        const fetchDay = async () => {
            if (!background) setLoadingData(true);
            try {
                const res = await apiClient.get<any>(`/rqc/tqc-eol-summary?modelId=${modelId}&cell=${activeTab}&startDate=${activeDay.isoDate}&endDate=${activeDay.isoDate}`);
                if (!cancelled) setDayData(res);
            } catch (error) {
                console.error("Failed to fetch TQC data for the selected day:", error);
            } finally {
                if (!cancelled) setLoadingData(false);
            }
        };
        fetchDay();
        return () => { cancelled = true; };
    }, [modelId, activeTab, activeDay, dayRefresh.refreshKey]);

    if (!modelId) {
        return (
            <div className="flex min-h-[calc(100vh-2rem)] flex-col bg-white">
                <PageHeader title="TQC End of Line" onBack={() => router.push('/dashboard-view')} />
                <EmptyState>Pilih model dari dashboard terlebih dahulu.</EmptyState>
            </div>
        );
    }

    const passRateData: any[] = tqcData?.passRateData || [];
    // Everything except the Pass Rate line follows the clicked day
    const viewData = activeDay && dayData ? dayData : tqcData;

    // Axes follow the data
    const defectAxis = scaleWithLimits((viewData?.topDefects || []).map((d: any) => d.absoluteVal), [DAILY_DEFECT_LIMIT]);

    const handleLineChartClick = (e: any) => {
        const label = e?.activeLabel ?? e?.activePayload?.[0]?.payload?.date;
        const point = passRateData.find(d => d.date === label);
        if (!point?.isoDate) return;
        setActiveDay(prev => (prev?.isoDate === point.isoDate ? null : { isoDate: point.isoDate, label: point.date }));
    };

    const passRate = viewData?.averagePassRate ?? 100;
    // Nothing checked in this selection, or nothing loaded: no rate to show (the API reports 100% pass then)
    const noData = !(viewData?.qtyChecking > 0);
    const waitingText = loadError ? 'Gagal memuat data TQC. Muat ulang halaman untuk mencoba lagi.' : 'Memuat data...';

    return (
        <div className="relative flex min-h-[calc(100vh-2rem)] flex-col bg-white text-gray-900 fit-page">
            <PageHeader title="TQC End of Line" onBack={() => router.push(`/model-dashboard?modelId=${modelId}`)} />

            {/* Covers the page while it loads, so nothing is clicked on stale figures */}
            {(loadingTabs || loadingData) && (
                <div role="status" className="absolute inset-0 z-40 flex items-center justify-center bg-white/60">
                    <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-5 py-3 text-sm font-semibold text-navy-700 shadow-lg">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-navy-700 border-t-transparent" aria-hidden />
                        Memuat data...
                    </div>
                </div>
            )}

            <div className="flex flex-col gap-4 p-3 lg:p-4 fit:min-h-0 fit:flex-1 fit:gap-2 fit:p-2">
                {/* Cells and date range */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    {!loadingTabs && tabs.length === 0
                        ? <span className="text-sm text-gray-500">{loadError ? 'Gagal memuat daftar cell.' : 'Belum ada data TQC End of Line untuk model ini.'}</span>
                        : <Tabs label="Cell" items={tabs.map(cell => ({ value: cell, label: cell }))} value={activeTab} onChange={setActiveTab} />}
                    <div className="w-full sm:ml-auto sm:w-auto">
                        <DateRangeFilter start={startDate} end={endDate} onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />
                    </div>
                </div>

                {/* Pass Rate: average and per day */}
                <div className="flex flex-col gap-4 lg:h-[280px] lg:flex-row fit:h-auto fit:min-h-0 fit:flex-[2] fit:gap-2">
                    <Panel title="Pass Rate" className="h-[260px] lg:h-auto lg:w-[300px] lg:shrink-0 fit:w-[240px]">
                        <div className="relative min-h-0 flex-1">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={[
                                            { name: 'Pass', value: noData ? 0 : passRate },
                                            { name: 'Fail', value: noData ? 100 : 100 - passRate }
                                        ]}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius="75%"
                                        outerRadius="95%"
                                        startAngle={90}
                                        endAngle={-270}
                                        dataKey="value"
                                        stroke="none"
                                    >
                                        <Cell fill={COLOR.pass} />
                                        <Cell fill={COLOR.grid} />
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="text-2xl font-semibold tabular-nums text-success lg:text-3xl fit:text-lg">{noData ? '–' : formatRate(passRate)}</span>
                            </div>
                        </div>
                    </Panel>

                    <Panel
                        title="Pass Rate per Hari"
                        className="h-[300px] min-w-0 lg:h-auto lg:flex-1"
                        action={activeDay && <FilterChip onClear={() => setActiveDay(null)}>{formatDate(activeDay.label)}</FilterChip>}
                    >
                        <div className="min-h-0 flex-1">
                            <PassRateTrendChart data={passRateData} selected={activeDay?.label ?? null} onClick={handleLineChartClick} emptyText={tqcData ? undefined : waitingText} />
                        </div>
                    </Panel>
                </div>

                {/* Defect rate of the current selection */}
                <div className="flex flex-wrap items-baseline justify-center gap-x-4 rounded-lg border border-gray-200 bg-white p-3 fit:shrink-0 fit:py-1">
                    <span className="text-sm font-bold uppercase tracking-wide text-navy-700">
                        TQC Defect Rate CTQ{activeDay ? ` (${formatDate(activeDay.label)})` : ''}
                    </span>
                    <span className="text-3xl font-semibold tabular-nums text-danger fit:text-2xl">{noData ? '–' : formatRate(viewData?.averageDefectRate || 0)}</span>
                </div>

                {/* Bottom Row */}
                <div className="flex flex-col gap-4 lg:h-[360px] lg:flex-row fit:h-auto fit:min-h-0 fit:flex-[3] fit:gap-2">
                    <Panel title="Defect CTQ" className="h-[360px] min-w-0 lg:h-auto lg:flex-[3]">
                        {!viewData?.topDefects?.length ? <EmptyState>{viewData ? 'Belum ada data defect.' : waitingText}</EmptyState> : (
                        <>
                        <OffScaleLimits className="mb-1" axisMax={defectAxis.domain[1]} limits={[{ name: 'defect limit', value: DAILY_DEFECT_LIMIT }]} />

                        <div className="min-h-0 w-full flex-1">
                            <ScrollableChart points={viewData.topDefects.length} perPoint={96}>
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={viewData.topDefects} margin={{ left: 0, right: 10, top: 24, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLOR.grid} />
                                    <Tooltip cursor={{ fill: '#F3F4F6' }} contentStyle={TOOLTIP_STYLE} formatter={(val: any, _name: any, item: any) => [`${formatDefectRate(val)} (${item?.payload?.qty ?? 0} pcs)`, 'Defect Rate']} />
                                    {/* Every defect name is shown (interval 0), wrapped to a few lines so they don't overlap */}
                                    <XAxis
                                        dataKey="name"
                                        interval={0}
                                        height={56}
                                        axisLine={{ stroke: COLOR.axis }}
                                        tickLine={false}
                                        tick={(props: any) => {
                                            const { x, y, payload } = props;
                                            const words = String(payload.value || '').split(/\s+/);
                                            const lines: string[] = [];
                                            for (const w of words) {
                                                const last = lines[lines.length - 1];
                                                if (last && (last + ' ' + w).length <= 18) lines[lines.length - 1] = last + ' ' + w;
                                                else lines.push(w);
                                            }
                                            const shown = lines.slice(0, 3);
                                            if (lines.length > 3) shown[2] = shown[2].replace(/.{0,1}$/, '…');
                                            return (
                                                <text x={x} y={y + 12} textAnchor="middle" fontSize={CHART_FONT} fill={COLOR.label}>
                                                    <title>{payload.value}</title>
                                                    {shown.map((l, i) => <tspan key={i} x={x} dy={i === 0 ? 0 : 14}>{l}</tspan>)}
                                                </text>
                                            );
                                        }}
                                    />
                                    <YAxis type="number" domain={defectAxis.domain} ticks={defectAxis.ticks} tickFormatter={formatAxisRate} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={{ stroke: COLOR.axis }} tickLine={false} />
                                    <ReferenceLine y={DAILY_DEFECT_LIMIT} stroke={COLOR.defect} strokeDasharray="5 5" strokeWidth={2} label={limitTag(`DEFECT LIMIT >${DAILY_DEFECT_LIMIT}%`, COLOR.defect)} />
                                    <Bar dataKey="absoluteVal" fill={COLOR.defect} maxBarSize={120}>
                                        <LabelList dataKey="absoluteVal" position="top" formatter={(v: any) => formatDefectRate(v)} fill={COLOR.defect} fontSize={CHART_FONT} fontWeight="bold" />
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                            </ScrollableChart>
                        </div>
                        </>
                        )}
                    </Panel>

                    {/* Qty Checking and Defect totals */}
                    <div className="grid grid-cols-2 gap-4 lg:flex lg:flex-1 lg:flex-col fit:gap-2">
                        <StatTile label="Qty Check" value={(viewData?.qtyChecking || 0).toLocaleString('id-ID')} className="flex-1" />
                        <StatTile label="Defect" value={(viewData?.qtyDefect || 0).toLocaleString('id-ID')} tone="defect" className="flex-1" />
                    </div>
                </div>
            </div>
        </div>
    );
}
