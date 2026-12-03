'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
// Rates: 2 decimals, above half up, exact half down (2,058 -> 2,06; 2,055 -> 2,05)
import { formatRate } from '../../../lib/format-rate';
import { apiClient } from '../../../lib/api-client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine, LabelList } from 'recharts';
import { modelLabel } from '../../../lib/model-label';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter, FilterChip, SelectFilter, Tabs } from '../../../components/dashboard/Filters';
import { EmptyState, Panel, StatTile } from '../../../components/dashboard/Panel';
import { CHART_FONT, COLOR } from '../../../lib/dashboard-theme';

// Bar colours follow the section headers: RQC gold, TQC red
const RQC_COLOR = COLOR.gold;
const TQC_COLOR = COLOR.defect;

export function DefectCtqClient({ searchParams }: { searchParams: any }) {
    const router = useRouter();
    const modelId = searchParams?.modelId;

    const [modelName, setModelName] = useState("LOADING...");
    const [usps, setUsps] = useState<string[]>(['BUNNY EAR', 'LINE UP 3 STRIPES', 'VARIASI WARNA']);
    const [activeUsp, setActiveUsp] = useState<string>('BUNNY EAR');

    // Filters
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [cell, setCell] = useState('');
    const [availableCells, setAvailableCells] = useState<string[]>([]);

    // Metrics Data
    const [rqcData, setRqcData] = useState({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });
    const [tqcData, setTqcData] = useState({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });

    // Chart Data
    const [rqcDefectRateByProcess, setRqcDefectRateByProcess] = useState<any[]>([]);
    const [rqcQtyDefect, setRqcQtyDefect] = useState<any[]>([]);
    const [tqcDefectRate, setTqcDefectRate] = useState<any[]>([]);
    const [tqcQtyDefect, setTqcQtyDefect] = useState<any[]>([]);

    // Cross-filter: a clicked process (RQC) / defect (TQC) narrows the Qty Defect chart next to it
    const [selectedProcess, setSelectedProcess] = useState<string | null>(null);
    const [selectedTqcDefect, setSelectedTqcDefect] = useState<string | null>(null);

    // Raw payload from API (to re-calc when active USP changes)
    const [summaryPayload, setSummaryPayload] = useState<any>(null);

    // Reload when someone adds / changes data
    const { refreshKey } = useDataRefresh();
    useEffect(() => {
        if (!modelId) return;
        const fetchDashboardData = async () => {
            try {
                // 1. Fetch Basic Model Info
                const modelRes = await apiClient.get(`/ctq-setup/models/${modelId}/tree`) as any;
                if (modelRes && modelRes.model) setModelName(modelLabel(modelRes.model) || "UNKNOWN MODEL");

                // 2. Fetch the CTQ Defect Summary API
                let url = `/rqc/defect-ctq-summary?modelId=${modelId}`;
                if (startDate) url += `&startDate=${startDate}`;
                if (endDate) url += `&endDate=${endDate}`;
                if (cell) url += `&cell=${encodeURIComponent(cell)}`;

                // 3. Fetch cells from headers
                // Only the cells are used here; the full header list is heavy
                const headersUrl = `/rqc/header-cells?modelId=${modelId}`;
                const [res, headersRes] = await Promise.all([
                    apiClient.get(url) as any,
                    apiClient.get(headersUrl) as any
                ]);

                if (headersRes) {
                    const uniqueCells = new Set<string>();
                    headersRes.forEach((h: any) => {
                        const c = (h.cell || '').trim();
                        if (c) uniqueCells.add(c);
                    });
                    setAvailableCells(Array.from(uniqueCells).sort());
                }

                if (res) {
                    setSummaryPayload(res);
                    if (res.usps && res.usps.length > 0) {
                        setUsps(res.usps);
                        // Only set activeUsp if the current one isn't valid anymore
                        if (!activeUsp || !res.usps.includes(activeUsp)) {
                            setActiveUsp(res.usps[0]);
                        }
                    } else {
                        setUsps([]);
                        setActiveUsp('');
                    }
                }
            } catch (error) {
                console.error("Failed to load Defect CTQ Summary:", error);
            }
        };
        fetchDashboardData();
    }, [modelId, startDate, endDate, cell, refreshKey]);

    // Update KPI Boxes & Charts when active USP or Payload changes
    useEffect(() => {
        setSelectedProcess(null);
        setSelectedTqcDefect(null);
        if (!summaryPayload || !activeUsp) {
            setRqcData({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });
            setTqcData({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });
            setRqcDefectRateByProcess([]);
            setRqcQtyDefect([]);
            setTqcDefectRate([]);
            setTqcQtyDefect([]);
            return;
        }

        const payload = summaryPayload;

        // 1. KPI Data for active USP
        if (payload.rqcData && payload.rqcData[activeUsp]) {
            setRqcData(payload.rqcData[activeUsp]);
        } else {
            setRqcData({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });
        }

        if (payload.tqcData && payload.tqcData[activeUsp]) {
            setTqcData(payload.tqcData[activeUsp]);
        } else {
            setTqcData({ passRate: 100, defectRate: 0, qtyCheck: 0, qtyDefect: 0 });
        }

        if (payload.rqcTopProcessesByUsp && payload.rqcTopProcessesByUsp[activeUsp]) {
            const mapped = payload.rqcTopProcessesByUsp[activeUsp];
            setRqcDefectRateByProcess([...mapped]); // Defect Rate
        } else {
            setRqcDefectRateByProcess([]);
        }

        if (payload.rqcTopDefectsByUsp && payload.rqcTopDefectsByUsp[activeUsp]) {
            const mapped = payload.rqcTopDefectsByUsp[activeUsp];
            setRqcQtyDefect([...mapped].sort((a: any, b: any) => b.qty - a.qty)); // Qty chart reads defects
        } else {
            setRqcQtyDefect([]);
        }

        if (payload.tqcTopDefectsByUsp && payload.tqcTopDefectsByUsp[activeUsp]) {
            const mapped = payload.tqcTopDefectsByUsp[activeUsp];
            setTqcDefectRate([...mapped]); // Defect Rate
            setTqcQtyDefect([...mapped].sort((a: any, b: any) => b.qty - a.qty)); // Re-sort by QTY
        } else {
            setTqcDefectRate([]);
            setTqcQtyDefect([]);
        }
    }, [summaryPayload, activeUsp]);

    // Format numbers
    const formatPct = (val: number) => formatRate(typeof val === 'number' ? val : 0);

    // Qty Defect charts after the cross-filter: RQC shows the clicked process's own quantities
    const rqcQtyShown = selectedProcess
        ? rqcQtyDefect
            .filter((d: any) => d.byProcess?.[selectedProcess])
            .map((d: any) => ({ ...d, qty: d.byProcess[selectedProcess] }))
            .sort((a: any, b: any) => b.qty - a.qty)
        : rqcQtyDefect;
    const tqcQtyShown = selectedTqcDefect ? tqcQtyDefect.filter((d: any) => d.name === selectedTqcDefect) : tqcQtyDefect;

    // KPI cards follow the cross-filter too: the clicked bar carries its own rate, defects and checked qty
    // (RQC: that process; TQC: that defect against all TQC checking)
    const kpiFor = (bar: any) => ({ passRate: 100 - (bar.rate || 0), defectRate: bar.rate || 0, qtyCheck: bar.qtyCheck || 0, qtyDefect: bar.qty || 0 });
    const selectedRqcBar = selectedProcess ? rqcDefectRateByProcess.find((p: any) => p.name === selectedProcess) : null;
    const selectedTqcBar = selectedTqcDefect ? tqcDefectRate.find((d: any) => d.name === selectedTqcDefect) : null;
    const rqcKpi = selectedRqcBar ? kpiFor(selectedRqcBar) : rqcData;
    const tqcKpi = selectedTqcBar ? kpiFor(selectedTqcBar) : tqcData;

    // Clicking the selected bar again clears the filter
    const toggle = (setter: React.Dispatch<React.SetStateAction<string | null>>) => (bar: any) => {
        const name = bar?.name ?? bar?.payload?.name;
        if (name) setter(prev => (prev === name ? null : name));
    };

    const formatQty = (val: number) => typeof val === 'number' ? val.toLocaleString('id-ID') : '0';

    const CustomTooltipPct = ({ active, payload }: any) => {
        if (active && payload && payload.length) {
            return (
                <div className="rounded-md border border-gray-200 bg-white p-2 text-xs text-gray-800 shadow-lg">
                    <p className="font-bold mb-1">{payload[0].payload.name}</p>
                    <p>{formatRate(payload[0].value)}</p>
                </div>
            );
        }
        return null;
    };

    const CustomTooltipQty = ({ active, payload }: any) => {
        if (active && payload && payload.length) {
            return (
                <div className="rounded-md border border-gray-200 bg-white p-2 text-xs text-gray-800 shadow-lg">
                    <p className="font-bold mb-1">{payload[0].payload.name}</p>
                    <p>{payload[0].value} Pcs</p>
                </div>
            );
        }
        return null;
    };


    // The four figures of one source
    const kpiBoxes = (title: string, tone: string, filter: string | null, kpi: any, checkLabel: string) => (
        <div className="flex flex-1 flex-col gap-2 fit:gap-1.5">
            <h2 className={`truncate rounded-md px-3 py-1.5 fit:py-1 text-center text-base font-bold uppercase tracking-wide ${tone}`}>
                {title}
                {/* The cards below show only the bar clicked in the charts */}
                {filter && <span className="text-sm font-semibold normal-case tracking-normal"> · {filter}</span>}
            </h2>
            <div className="grid grid-cols-2 gap-2 fit:grid-cols-4 fit:gap-1.5">
                <StatTile label="Pass Rate" value={formatPct(kpi.passRate)} tone="pass" />
                <StatTile label="Defect Rate" value={formatPct(kpi.defectRate)} tone="defect" />
                <StatTile label={checkLabel} value={formatQty(kpi.qtyCheck)} />
                <StatTile label="Qty Defect" value={formatQty(kpi.qtyDefect)} tone="defect" />
            </div>
        </div>
    );

    // One horizontal bar chart. A rate chart cross-filters on click; the clicked filter shows as a chip.
    const barChart = ({ title, data, dataKey, color, selected, onClear, onSelect, labelWidth }: {
        title: string;
        data: any[];
        dataKey: 'rate' | 'qty';
        color: string;
        selected: string | null;
        onClear: () => void;
        onSelect?: (bar: any) => void;
        labelWidth: number;
    }) => (
        <Panel title={title} className="h-[var(--chart-height)] min-w-0 xl:h-auto fit:h-auto" action={selected && <FilterChip onClear={onClear}>{selected}</FilterChip>}>
            {data.length === 0 ? <EmptyState>{summaryPayload ? 'Belum ada data.' : 'Memuat data...'}</EmptyState> : (
            // Held sideways the chart gets what is left of the screen and scrolls when its names don't fit
            <div className="min-h-[150px] flex-1 fit:min-h-0 fit:overflow-y-auto">
                <div className="h-full fit:min-h-[var(--rows-height)]" style={{ '--rows-height': `${data.length * 22}px` } as React.CSSProperties}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} layout="vertical" margin={{ top: 0, right: 52, left: 0, bottom: 0 }}>
                        <XAxis type="number" hide />
                        <YAxis dataKey="name" type="category" width={labelWidth} interval={0} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={false} tickLine={false} />
                        <Tooltip content={dataKey === 'rate' ? <CustomTooltipPct /> : <CustomTooltipQty />} />
                        <Bar dataKey={dataKey} maxBarSize={32} isAnimationActive={false} cursor={onSelect ? 'pointer' : undefined} onClick={onSelect}>
                            <LabelList dataKey={dataKey} position="right" fontSize={CHART_FONT} fill={COLOR.label} formatter={dataKey === 'rate' ? (val: number) => formatPct(val) : undefined} />
                            {data.map((entry: any, index: number) => (
                                <Cell key={`cell-${index}`} fill={color} fillOpacity={onSelect && selected && entry.name !== selected ? 0.3 : 1} />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
                </div>
            </div>
            )}
        </Panel>
    );

    // Tall enough for every name of the longest chart
    const chartRows = Math.max(rqcDefectRateByProcess.length, rqcQtyShown.length, tqcDefectRate.length, tqcQtyShown.length);

    return (
        <div className="flex min-h-[calc(100vh-2rem)] flex-col bg-white font-sans fit-page">
            <PageHeader title="Summary USP CTQ Defect" highlight={modelId ? modelName : undefined} onBack={() => router.push(`/model-dashboard?modelId=${modelId}`)} />

            <div className="flex w-full flex-1 flex-col gap-4 p-3 lg:p-4 fit:min-h-0 fit:gap-2 fit:p-2">
                {/* Filters Row */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <DateRangeFilter start={startDate} end={endDate} onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />
                    <Tabs label="USP" items={usps.map(usp => ({ value: usp, label: usp }))} value={activeUsp} onChange={setActiveUsp} />
                    <SelectFilter
                        label="Factory/Cell"
                        className="w-full sm:w-60"
                        value={cell}
                        onChange={setCell}
                        options={[{ value: '', label: 'Semua' }, ...availableCells.map(c => ({ value: c, label: c }))]}
                    />
                </div>

                {/* KPI Boxes */}
                <div className="flex flex-col gap-4 md:flex-row fit:shrink-0 fit:gap-2">
                    {kpiBoxes('RQC', 'bg-gold-500 text-navy-700', selectedProcess, rqcKpi, 'Qty Check')}
                    {kpiBoxes('TQC', 'bg-danger text-white', selectedTqcDefect, tqcKpi, 'Qty Checking')}
                </div>

                {/* CHARTS */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:min-h-[var(--chart-height)] xl:flex-1 xl:grid-cols-4 fit:min-h-0 fit:flex-1 fit:grid-cols-4 fit:gap-2" style={{ '--chart-height': `${Math.max(360, chartRows * 36 + 70)}px` } as React.CSSProperties}>
                    {barChart({ title: 'RQC Defect Rate by Process', data: rqcDefectRateByProcess, dataKey: 'rate', color: RQC_COLOR, selected: selectedProcess, onClear: () => setSelectedProcess(null), onSelect: toggle(setSelectedProcess), labelWidth: 120 })}
                    {barChart({ title: 'Qty Defect (RQC)', data: rqcQtyShown, dataKey: 'qty', color: RQC_COLOR, selected: selectedProcess, onClear: () => setSelectedProcess(null), labelWidth: 120 })}
                    {barChart({ title: 'TQC Defect Rate', data: tqcDefectRate, dataKey: 'rate', color: TQC_COLOR, selected: selectedTqcDefect, onClear: () => setSelectedTqcDefect(null), onSelect: toggle(setSelectedTqcDefect), labelWidth: 140 })}
                    {barChart({ title: 'TQC Qty Defect', data: tqcQtyShown, dataKey: 'qty', color: TQC_COLOR, selected: selectedTqcDefect, onClear: () => setSelectedTqcDefect(null), labelWidth: 140 })}
                </div>
            </div>
        </div>
    );
}
