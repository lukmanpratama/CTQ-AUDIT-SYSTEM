'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
// Rates: 2 decimals, above half up, exact half down (2,058 -> 2,06; 2,055 -> 2,05)
import { formatAxisRate, formatRate, roundRate } from '../../../lib/format-rate';
import { formatDate } from '../../../lib/format-date';
import { DAILY_DEFECT_LIMIT, WEEKLY_DEFECT_LIMIT, scaleWithLimits, zeroBasedScale } from '../../../lib/chart-scale';
import { limitTag, OffScaleLimits } from '../../../components/charts/LimitLine';
import { PassRateTrendChart } from '../../../components/charts/PassRateTrendChart';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter, FilterChip, SelectFilter, Tabs } from '../../../components/dashboard/Filters';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';
import { Modal } from '../../../components/dashboard/Modal';
import { CHART_FONT, COLOR, TOOLTIP_STYLE } from '../../../lib/dashboard-theme';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, ReferenceLine, LabelList, Tooltip } from 'recharts';
import { apiClient } from '../../../lib/api-client';
import { useDataRefresh } from '../../../lib/use-data-refresh';

// INHOUSE treatment cells (NOSEW 9, PRINTING 1, ...) are grouped under the TREATMENT tab
const TREATMENT_KEYWORDS = ['NOSEW', 'EMBOSS', 'EMBROIDERY', 'PRINTING'];
const treatmentKeyword = (cell: string) => TREATMENT_KEYWORDS.find(kw => (cell || '').toUpperCase().includes(kw)) || null;

// Short chart animations so switching cell/area/filters feels smooth instead of redrawing from zero
const CHART_ANIMATION_MS = 350;

// YYYY-MM-DD from the local calendar date. toISOString() uses UTC, which in WIB (UTC+7)
// turned a clicked "7 Oct 2026" into 2026-10-06 and filtered the wrong day.
const toLocalIsoDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function RqcInlineClient({ searchParams }: { searchParams: any }) {
    const router = useRouter();
    const modelId = searchParams?.modelId;

    const [treatmentCells, setTreatmentCells] = useState<string[]>([]);
    const [regularCells, setRegularCells] = useState<string[]>([]);
    const [activeTab, setActiveTab] = useState<string>('');
    const [activeTreatmentSubTab, setActiveTreatmentSubTab] = useState<string>('');
    const [loadingTabs, setLoadingTabs] = useState<boolean>(true);

    useEffect(() => {
        if (!modelId) {
            setLoadingTabs(false);
            return;
        }

        const fetchCells = async () => {
            setLoadingTabs(true);
            try {
                // Only the cells are used here; the full header list is heavy
                const headers = await apiClient.get<any[]>(`/rqc/header-cells?modelId=${modelId}`);

                const uniqueCells = new Set<string>();
                (headers || []).forEach(h => {
                    if (h.cell) uniqueCells.add(h.cell.trim().toUpperCase());
                    // Edge case: if they left cell blank but factory is INHOUSE
                    if (!h.cell && h.factory?.factory === 'INHOUSE') {
                        // Usually handled, but strictly checking `h.cell` per requirement
                    }
                });

                const tCells: string[] = [];
                const rCells: string[] = [];

                uniqueCells.forEach(cell => {
                    const isTreatment = TREATMENT_KEYWORDS.some(kw => cell.includes(kw));
                    if (isTreatment) {
                        tCells.push(cell);
                    } else {
                        rCells.push(cell);
                    }
                });

                tCells.sort();
                rCells.sort();

                setTreatmentCells(tCells);
                setRegularCells(rCells);

                // Set initial tabs
                if (rCells.length > 0) {
                    setActiveTab(rCells[0]);
                } else if (tCells.length > 0) {
                    setActiveTab('TREATMENT');
                    setActiveTreatmentSubTab(tCells[0]);
                }

            } catch (error) {
                console.error("Failed to fetch cells:", error);
            } finally {
                setLoadingTabs(false);
            }
        };

        fetchCells();
    }, [modelId]);

    // ---- Interactive State ----
    const [activeDateFilter, setActiveDateFilter] = useState<string | null>(null);
    const [activeAreaFilter, setActiveAreaFilter] = useState<string | null>(null);
    // Process clicked on Percentage Defect Treatment: the other bars dim and the rest of the page follows it
    const [activeProcess, setActiveProcess] = useState<string | null>(null);

    const [globalStartDate, setGlobalStartDate] = useState<string>('');
    const [globalEndDate, setGlobalEndDate] = useState<string>('');
    const [checkingTimeFilter, setCheckingTimeFilter] = useState<string>('CHECKING TIME');

    // ---- Data State ----
    const [kpiData, setKpiData] = useState<any>(null);
    const [trendsData, setTrendsData] = useState<any[] | null>(null);
    const [processDefectData, setProcessDefectData] = useState<any>(null);
    // Cell the processDefectData belongs to; the previous cell's data stays visible (dimmed) while the new one loads
    const [processDefectCell, setProcessDefectCell] = useState<string>('');
    const [loadingData, setLoadingData] = useState(false);

    // ---- Immediate Action Modal State ----
    const [isImmediateActionModalOpen, setIsImmediateActionModalOpen] = useState(false);
    const [immediateActionData, setImmediateActionData] = useState<any[]>([]);
    const [immediateActionStartDate, setImmediateActionStartDate] = useState('');
    const [immediateActionEndDate, setImmediateActionEndDate] = useState('');
    const [loadingImmediateAction, setLoadingImmediateAction] = useState(false);

    const currentCell = activeTab === 'TREATMENT' ? activeTreatmentSubTab : activeTab;

    useEffect(() => {
        // Reset sub-filters on cell change
        setActiveDateFilter(null);
        setActiveAreaFilter(null);
        setActiveProcess(null);
    }, [currentCell]);

    // Areas this cell is about: treatment cells -> TREATMENT, a cell named like an area (INCOMING BOTTOM) -> that area.
    // Stray audits recorded under other areas for these cells are left out.
    const rawAreas: any[] = processDefectData?.areas || [];
    const cellUpper = (currentCell || '').toUpperCase();
    const cellTreatment = treatmentKeyword(currentCell);
    const allAreas: any[] = cellTreatment
        ? rawAreas.filter((a: any) => a.areaName === 'TREATMENT')
        : rawAreas.some((a: any) => (a.areaName || '').toUpperCase() === cellUpper)
            ? rawAreas.filter((a: any) => (a.areaName || '').toUpperCase() === cellUpper)
            : rawAreas;
    const availableAreas: string[] = allAreas.map((a: any) => a.areaName);
    // The selected area, or the first one (shown as selected) when nothing was clicked yet
    const effectiveArea: string | null = activeAreaFilter && availableAreas.includes(activeAreaFilter)
        ? activeAreaFilter
        : (availableAreas[0] ?? null);
    const dataReady = processDefectCell === currentCell;

    // A process belongs to one area, so switching area clears it
    useEffect(() => {
        setActiveProcess(null);
    }, [effectiveArea]);

    // 1. Fetch Process Defects (Independent of Area Filter so navigation persists)
    // Reload when someone adds / changes data, keeping the current view on screen
    const { refreshKey, isBackgroundRefresh } = useDataRefresh();
    useEffect(() => {
        if (!modelId || !currentCell) return;

        const background = isBackgroundRefresh();
        const fetchProcessDefects = async () => {
            if (!background) setLoadingData(true);
            try {
                let dateParam = '';
                if (activeDateFilter) {
                    const parsedDate = new Date(activeDateFilter);
                    if (!isNaN(parsedDate.getTime())) {
                        const isoDate = toLocalIsoDate(parsedDate);
                        dateParam = `&startDate=${isoDate}&endDate=${isoDate}`;
                    }
                } else {
                    if (globalStartDate) dateParam += `&startDate=${globalStartDate}`;
                    if (globalEndDate) dateParam += `&endDate=${globalEndDate}`;
                }

                let timeParam = '';
                if (checkingTimeFilter && checkingTimeFilter !== 'CHECKING TIME') {
                    timeParam = `&checkingTime=${checkingTimeFilter}`;
                }

                const resProcess = await apiClient.get<any>(`/rqc/process-defects?modelId=${modelId}&cell=${encodeURIComponent(currentCell)}${dateParam}${timeParam}`);
                setProcessDefectData(resProcess);
                setProcessDefectCell(currentCell);
            } catch (err) {
                console.error("Failed to fetch process defects:", err);
            } finally {
                setLoadingData(false);
            }
        };
        fetchProcessDefects();
    }, [modelId, currentCell, activeDateFilter, globalStartDate, globalEndDate, checkingTimeFilter, refreshKey]);

    // --- Fetch Immediate Actions ---
    useEffect(() => {
        if (!isImmediateActionModalOpen || !modelId || !currentCell) return;

        const fetchImmediateActions = async () => {
            setLoadingImmediateAction(true);
            try {
                let params = `?modelId=${modelId}&cell=${currentCell}`;
                if (effectiveArea) params += `&areaName=${encodeURIComponent(effectiveArea)}`;
                if (immediateActionStartDate) params += `&startDate=${immediateActionStartDate}`;
                if (immediateActionEndDate) params += `&endDate=${immediateActionEndDate}`;

                const res = await apiClient.get<any[]>(`/rqc/immediate-actions${params}`);
                setImmediateActionData(res || []);
            } catch (err) {
                console.error("Failed to fetch immediate actions:", err);
            } finally {
                setLoadingImmediateAction(false);
            }
        };
        fetchImmediateActions();
    }, [isImmediateActionModalOpen, modelId, currentCell, effectiveArea, immediateActionStartDate, immediateActionEndDate]);

    // 2a. Pass rate trend: global date range only. A clicked date dims the other days (like Home) instead of removing them
    useEffect(() => {
        if (!modelId || !currentCell || !dataReady) return;

        const fetchTrends = async () => {
            try {
                let dateParam = '';
                if (globalStartDate) dateParam += `&startDate=${globalStartDate}`;
                if (globalEndDate) dateParam += `&endDate=${globalEndDate}`;
                let timeParam = '';
                if (checkingTimeFilter && checkingTimeFilter !== 'CHECKING TIME') {
                    timeParam = `&checkingTime=${checkingTimeFilter}`;
                }
                const areaParam = effectiveArea ? `&areaName=${encodeURIComponent(effectiveArea)}` : '';
                const processParam = activeProcess ? `&processName=${encodeURIComponent(activeProcess)}` : '';
                const resTrends = await apiClient.get<any>(`/rqc/trends?modelId=${modelId}&cell=${encodeURIComponent(currentCell)}${dateParam}${timeParam}${areaParam}${processParam}`);
                setTrendsData(resTrends?.dailyTrend || []);
            } catch (err) {
                setTrendsData(current => current ?? []);
                console.error("Failed to fetch trends:", err);
            }
        };
        fetchTrends();
    }, [modelId, currentCell, dataReady, globalStartDate, globalEndDate, checkingTimeFilter, effectiveArea, activeProcess]);

    // 2b. Fetch KPIs (follow the clicked date and the Area Filter)
    useEffect(() => {
        if (!modelId || !currentCell || !dataReady) return;

        const fetchKpis = async () => {
            try {
                let dateParam = '';
                if (activeDateFilter) {
                    const parsedDate = new Date(activeDateFilter);
                    if (!isNaN(parsedDate.getTime())) {
                        const isoDate = toLocalIsoDate(parsedDate);
                        dateParam = `&startDate=${isoDate}&endDate=${isoDate}`;
                    }
                } else {
                    if (globalStartDate) dateParam += `&startDate=${globalStartDate}`;
                    if (globalEndDate) dateParam += `&endDate=${globalEndDate}`;
                }

                let timeParam = '';
                if (checkingTimeFilter && checkingTimeFilter !== 'CHECKING TIME') {
                    timeParam = `&checkingTime=${checkingTimeFilter}`;
                }

                const areaParam = effectiveArea ? `&areaName=${encodeURIComponent(effectiveArea)}` : '';

                const resKpis = await apiClient.get<any>(`/rqc/kpis?modelId=${modelId}&cell=${encodeURIComponent(currentCell)}${dateParam}${timeParam}${areaParam}`);
                setKpiData(resKpis);
            } catch (err) {
                console.error("Failed to fetch KPIs:", err);
            }
        };
        fetchKpis();
    }, [modelId, currentCell, dataReady, activeDateFilter, globalStartDate, globalEndDate, checkingTimeFilter, effectiveArea]);

    // Handle line chart click
    // Clicking anywhere on a day's column (point, label or empty space) selects that day, like Home
    const handleLineChartClick = (data: any) => {
        const clickedDate = data?.activeLabel ?? data?.activePayload?.[0]?.payload?.date;
        if (!clickedDate) return;
        setActiveDateFilter(prev => (prev === clickedDate ? null : clickedDate)); // same day again = clear
    };

    // ---- Computed Data Map ----

    // Trends: Map passRate to purely RQC raw metric integers, filtering out dates that only have TQC data (0 RQC checking)
    const passRateData = (trendsData || [])
        .filter((d: any) => d.rawRqcChecking > 0) // Only plot dates that actually have RQC audit records
        .map((d: any) => {
            let exactDailyPass = 100;
            if (d.rawRqcChecking > 0 && d.rawRqcDefect != null) {
                exactDailyPass = ((d.rawRqcChecking - d.rawRqcDefect) / d.rawRqcChecking) * 100;
            }
            return {
                ...d,
                passRate: roundRate(exactDailyPass)
            };
        });

    // Defect breakdown: only the selected area
    const areas = effectiveArea
        ? allAreas.filter((a: any) => a.areaName === effectiveArea)
        : allAreas;

    let detailDefectMap = new Map<string, number>();
    let pctTreatmentData: any[] = [];
    let totRqcCheckingMorning = 0;
    let totRqcCheckingAfternoon = 0;
    let totRqcDefectMorning = 0;
    let totRqcDefectAfternoon = 0;

    let globalAreaChecking = 0;

    // First Pass: Calculate total area checking to act as the exact mathematical denominator for Percentage Defect Treatment
    areas.forEach((area: any) => {
        area.processes.forEach((proc: any) => {
            globalAreaChecking += (proc.qtyCheckingMorning || 0) + (proc.qtyCheckingAfternoon || 0);
        });
    });

    // Processes the rest of the page counts: all of them, or only the one clicked on Percentage Defect Treatment
    const isFocused = (proc: any) => !activeProcess || proc.processName === activeProcess;
    let focusChecking = 0;
    let focusDefect = 0;
    areas.forEach((area: any) => {
        area.processes.filter(isFocused).forEach((proc: any) => {
            focusChecking += (proc.qtyCheckingMorning || 0) + (proc.qtyCheckingAfternoon || 0);
            focusDefect += (proc.qtyDefectMorning || 0) + (proc.qtyDefectAfternoon || 0);
        });
    });

    // Enforce 100% Pass Rate if 0 checks/0 defects, otherwise mathematically absolute ratio
    const manualRqcPassRate = focusChecking > 0
        ? ((focusChecking - focusDefect) / focusChecking) * 100
        : 100;

    // Consistency audit doughnut assignment
    const rqcPassRate = roundRate(manualRqcPassRate);
    // The doughnut's remainder, so both parts add up to 100
    const rqcDefectRate = roundRate(100 - rqcPassRate);
    const consistencyData = [
        { value: rqcPassRate },
        { value: rqcDefectRate > 0 ? rqcDefectRate : 0 }
    ];

    areas.forEach((area: any) => {
        area.processes.forEach((proc: any) => {
            // Collect process level defect percentage using Global Area Checking as Denominator
            const mDef = proc.qtyDefectMorning || 0;
            const aDef = proc.qtyDefectAfternoon || 0;
            const processTotalDefect = mDef + aDef;

            // Recalculate based on user requirement: 1 defect / 400 total checking = 0.25%
            let customDefectRate = 0;
            if (globalAreaChecking > 0 && processTotalDefect > 0) {
                customDefectRate = (processTotalDefect / globalAreaChecking) * 100;
            }

            if (customDefectRate > 0) {
                pctTreatmentData.push({
                    name: proc.processName,
                    val: -customDefectRate,
                    absoluteVal: customDefectRate
                });
            }

            // Every process stays on Percentage Defect Treatment (dimmed when another one is clicked);
            // the other charts only count the clicked process
            if (!isFocused(proc)) return;

            // Collect exact defect quantities
            proc.defects.forEach((d: any) => {
                const current = detailDefectMap.get(d.defectName) || 0;
                detailDefectMap.set(d.defectName, current + d.qtyDefect);
            });

            totRqcCheckingMorning += proc.qtyCheckingMorning || 0;
            totRqcCheckingAfternoon += proc.qtyCheckingAfternoon || 0;
            totRqcDefectMorning += proc.qtyDefectMorning || 0;
            totRqcDefectAfternoon += proc.qtyDefectAfternoon || 0;
        });
    });

    // Add empty cases if empty
    if (pctTreatmentData.length === 0) {
        pctTreatmentData = [{ name: 'NO DEFECT', val: 0, absoluteVal: 0 }];
    } else {
        pctTreatmentData.sort((a, b) => b.absoluteVal - a.absoluteVal);
    }

    let detailDefectData = Array.from(detailDefectMap.entries()).map(([name, value]) => ({ name, value }));
    detailDefectData.sort((a, b) => b.value - a.value);
    if (detailDefectData.length === 0) {
        detailDefectData = [{ name: 'NO DEFECT', value: 0 }];
    }

    const morningData = [{ name: 'MORNING', checking: totRqcCheckingMorning, defect: totRqcDefectMorning }];
    const afternoonData = [{ name: 'AFTERNOON', checking: totRqcCheckingAfternoon, defect: totRqcDefectAfternoon }];

    // Axes follow the data
    const pctAxis = scaleWithLimits(pctTreatmentData.map(d => d.absoluteVal), [WEEKLY_DEFECT_LIMIT, DAILY_DEFECT_LIMIT]);
    const detailAxis = zeroBasedScale(detailDefectData.map(d => d.value), { integer: true });
    // A tag goes on the side of its line that has room
    const limitAnchor = (limit: number) => (limit / pctAxis.domain[1] > 0.5 ? 'end' as const : 'start' as const);
    const limitInView = pctAxis.domain[1] >= WEEKLY_DEFECT_LIMIT;

    // The big center defect rate box: total Qty Defect / total Qty Check (e.g. 2 / 80 = 2,5%).
    // It used to average the per-process percentages, which gave 1,25% for that same data.
    const overallDefectRate = focusChecking > 0 ? (focusDefect / focusChecking) * 100 : 0;

    const handleProcessClick = (entry: any) => {
        const name = entry?.name ?? entry?.payload?.name;
        if (!name || name === 'NO DEFECT') return;
        setActiveProcess(prev => (prev === name ? null : name)); // same process again = clear
    };

    const cellTabs = [
        ...(treatmentCells.length > 0 ? [{ value: 'TREATMENT', label: 'Treatment' }] : []),
        ...regularCells.map(cell => ({ value: cell, label: cell })),
    ];
    const selectCell = (value: string) => {
        setActiveTab(value);
        if (value === 'TREATMENT' && !activeTreatmentSubTab && treatmentCells.length > 0) {
            setActiveTreatmentSubTab(treatmentCells[0]);
        }
    };
    // Second row: the treatment cells under TREATMENT, otherwise the areas of the cell
    const areaTabs = activeTab === 'TREATMENT'
        ? { items: treatmentCells, value: activeTreatmentSubTab, onChange: setActiveTreatmentSubTab }
        : { items: availableAreas, value: effectiveArea, onChange: setActiveAreaFilter };

    const photoUrl = (photo: string) => (photo.startsWith('http') ? photo : `/api/files/${photo}`);
    const photoLink = (photo: string | null | undefined, alt: string) => photo ? (
        <a href={photoUrl(photo)} target="_blank" rel="noreferrer" className="inline-block">
            <img src={photoUrl(photo)} alt={alt} className="h-16 w-16 rounded-md border border-gray-200 object-cover hover:brightness-90" />
        </a>
    ) : <span className="text-xs text-gray-400">-</span>;

    // Qty Check and Qty Defect of one checking time, side by side
    const qtyPanel = (title: string, data: any[]) => (
        <Panel title={title} className="flex-1">
            <div className="mx-auto min-h-0 w-full max-w-[120px] flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ left: 0, right: 0, bottom: 0, top: 20 }} barGap={0} barSize={44}>
                        <Tooltip cursor={{ fill: 'transparent' }} contentStyle={TOOLTIP_STYLE} />
                        <XAxis dataKey="name" tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={{ stroke: COLOR.axis }} tickLine={false} />
                        <YAxis hide />
                        <Bar animationDuration={CHART_ANIMATION_MS} dataKey="checking" fill={COLOR.navy}>
                            <LabelList dataKey="checking" position="top" fill="#FFFFFF" fontSize={CHART_FONT} fontWeight="bold" dy={22} formatter={(v: any) => v > 0 ? v : ''} />
                        </Bar>
                        <Bar animationDuration={CHART_ANIMATION_MS} dataKey="defect" fill={COLOR.defect}>
                            <LabelList dataKey="defect" position="top" fill={COLOR.defect} fontSize={CHART_FONT} fontWeight="bold" dy={-5} formatter={(v: any) => v > 0 ? v : ''} />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </Panel>
    );

    return (
        <div className="flex min-h-[calc(100vh-2rem)] w-full flex-col bg-white font-sans text-gray-900" style={{ minWidth: '1200px' }}>
            <PageHeader title="RQC Inline" onBack={() => router.push(modelId ? `/model-dashboard?modelId=${modelId}` : '/dashboard-view')} />

            <div className="flex flex-1 flex-col gap-4 p-4">
            {/* Cells, checking time and date range */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                {loadingTabs
                    ? <div className="text-sm text-gray-500">Memuat menu...</div>
                    : <Tabs label="Cell" items={cellTabs} value={activeTab} onChange={selectCell} />}

                <div className="flex items-center gap-3">
                    <SelectFilter
                        label="Checking Time"
                        value={checkingTimeFilter}
                        onChange={setCheckingTimeFilter}
                        options={[
                            { value: 'CHECKING TIME', label: 'All' },
                            { value: 'Morning', label: 'Morning' },
                            { value: 'Afternoon', label: 'Afternoon' },
                        ]}
                    />
                    <DateRangeFilter start={globalStartDate} end={globalEndDate} onChange={(start, end) => { setGlobalStartDate(start); setGlobalEndDate(end); }} />
                </div>
            </div>

            {areaTabs.items.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-2">
                    <span className="text-xs font-semibold uppercase text-gray-500">Area</span>
                    <Tabs label="Area" items={areaTabs.items.map(name => ({ value: name, label: name }))} value={areaTabs.value} onChange={areaTabs.onChange} />
                </div>
            )}

            {/* Charts stay on screen while new data loads (dimmed), so switching menus doesn't flash */}
            <div className={`flex flex-col gap-4 transition-opacity duration-300 ${loadingData || !dataReady ? 'opacity-60' : 'opacity-100'}`}>
            {/* Consistency Audit & Line Chart Row */}
            <div className="flex h-[280px] gap-4">
                {/* Consistency Audit Donut */}
                <Panel title="Consistency Audit" className="w-[300px] shrink-0">
                    <div className="relative min-h-0 flex-1">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    animationDuration={CHART_ANIMATION_MS}
                                    data={consistencyData}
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
                            <span className="text-3xl font-semibold tabular-nums text-success">{formatRate(rqcPassRate)}</span>
                        </div>
                    </div>
                </Panel>

                {/* Pass Rate Line Chart */}
                <Panel
                    title="Pass Rate"
                    className="flex-1"
                    action={activeDateFilter && <FilterChip onClear={() => setActiveDateFilter(null)}>{formatDate(activeDateFilter)}</FilterChip>}
                >
                    <div className="min-h-0 flex-1">
                        <PassRateTrendChart data={passRateData} selected={activeDateFilter} onClick={handleLineChartClick} animationDuration={CHART_ANIMATION_MS} emptyText={trendsData ? undefined : 'Memuat data...'} />
                    </div>
                </Panel>
            </div>

            {/* Defect rate of the current selection, and its Immediate Actions */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 bg-white p-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-4">
                    <span className="text-sm font-bold uppercase tracking-wide text-navy-700">{currentCell}{effectiveArea ? ` - ${effectiveArea}` : ''}{activeProcess ? ` - ${activeProcess}` : ''} Defect Rate {activeDateFilter ? `(${formatDate(activeDateFilter)})` : ''}</span>
                    <span className="text-3xl font-semibold tabular-nums text-danger">{formatRate(overallDefectRate)}</span>
                </div>
                <button type="button" onClick={() => setIsImmediateActionModalOpen(true)} className="admin-btn admin-btn-primary h-10 shrink-0 px-6 font-semibold uppercase">
                    Immediate Action
                </button>
            </div>

            {/* Bottom Row - 4 Charts */}
            <div className="flex h-[360px] gap-4">
                {/* 1. Percentage Defect Treatment */}
                <Panel
                    title={`Percentage Defect ${cellTreatment || effectiveArea || 'Treatment'}`}
                    className="flex-[2]"
                    action={activeProcess && <FilterChip className="max-w-[220px]" onClear={() => setActiveProcess(null)}>{activeProcess}</FilterChip>}
                >
                    <OffScaleLimits
                        className="mb-1"
                        axisMax={pctAxis.domain[1]}
                        limits={[{ name: 'weekly', value: WEEKLY_DEFECT_LIMIT }, { name: 'daily', value: DAILY_DEFECT_LIMIT }]}
                    />
                    <div className="min-h-0 w-full flex-1">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={pctTreatmentData} layout="vertical" margin={{ left: 0, right: 52, top: limitInView ? 44 : 5 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={COLOR.grid} />
                                <Tooltip cursor={{ fill: 'transparent' }} contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [formatRate(v), 'Defect Rate']} />
                                <XAxis type="number" domain={pctAxis.domain} ticks={pctAxis.ticks} tickFormatter={formatAxisRate} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={{ stroke: COLOR.axis }} tickLine={{ stroke: COLOR.axis }} />
                                <YAxis type="category" dataKey="name" tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={{ stroke: COLOR.axis }} tickLine={false} width={140} />
                                {/* A line beyond the end of the axis is not drawn; OffScaleLimits names it instead */}
                                <ReferenceLine x={WEEKLY_DEFECT_LIMIT} stroke={COLOR.weeklyLimit} strokeDasharray="5 5" label={limitTag(`WEEKLY DEFECT LIMIT >${WEEKLY_DEFECT_LIMIT}%`, COLOR.weeklyLimit, { anchor: limitAnchor(WEEKLY_DEFECT_LIMIT), raise: 20 })} />
                                <ReferenceLine x={DAILY_DEFECT_LIMIT} stroke={COLOR.defect} strokeDasharray="5 5" label={limitTag(`DAILY DEFECT LIMIT >${DAILY_DEFECT_LIMIT}%`, COLOR.defect, { anchor: limitAnchor(DAILY_DEFECT_LIMIT) })} />
                                <Bar animationDuration={CHART_ANIMATION_MS} dataKey="absoluteVal" fill={COLOR.defect} barSize={20} onClick={handleProcessClick} style={{ cursor: 'pointer' }}>
                                    {pctTreatmentData.map((entry: any) => (
                                        <Cell
                                            key={`pct-${entry.name}`}
                                            fill={COLOR.defect}
                                            fillOpacity={activeProcess && entry.name !== activeProcess ? 0.2 : 1}
                                        />
                                    ))}
                                    <LabelList
                                        dataKey="absoluteVal"
                                        content={(props: any) => {
                                            const { x, y, width, height, value, index } = props;
                                            if (!(value > 0) || isNaN(x) || isNaN(y)) return null;
                                            const entry = pctTreatmentData[index];
                                            const faded = !!activeProcess && entry?.name !== activeProcess;
                                            return (
                                                <text x={x + width + 5} y={y + height / 2} dy={4} fill={COLOR.defect} fillOpacity={faded ? 0.2 : 1} fontSize={CHART_FONT} fontWeight="bold">
                                                    {formatRate(value)}
                                                </text>
                                            );
                                        }}
                                    />
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </Panel>

                {/* 2. Detail Defect */}
                <Panel title="Detail Defect" className="flex-[1.5]">
                    <div className="min-h-0 w-full flex-1">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={detailDefectData} layout="vertical" margin={{ left: 0, right: 36, top: 5 }}>
                                <Tooltip cursor={{ fill: 'transparent' }} contentStyle={TOOLTIP_STYLE} />
                                <XAxis type="number" domain={detailAxis.domain} ticks={detailAxis.ticks} axisLine={{ stroke: COLOR.axis }} tickLine={{ stroke: COLOR.axis }} tick={{ fontSize: CHART_FONT, fill: COLOR.label }} />
                                <YAxis type="category" dataKey="name" tick={{ fontSize: CHART_FONT, fill: COLOR.label }} axisLine={{ stroke: COLOR.axis }} tickLine={false} width={110} />
                                <Bar animationDuration={CHART_ANIMATION_MS} dataKey="value" fill={COLOR.defect} barSize={20}>
                                    <LabelList dataKey="value" position="right" fill={COLOR.label} fontSize={CHART_FONT} fontWeight="bold" />
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </Panel>

                {/* 3 and 4. Qty Checking by checking time */}
                {qtyPanel('Qty Checking Morning', morningData)}
                {qtyPanel('Qty Checking Afternoon', afternoonData)}
            </div>

            </div>
            </div>

            {isImmediateActionModalOpen && (
                <Modal
                    title="Immediate Action"
                    subtitle={`Cell: ${currentCell} · Area: ${effectiveArea || 'All'}`}
                    size="xl"
                    fullHeight
                    onClose={() => setIsImmediateActionModalOpen(false)}
                >
                    <div className="flex h-full flex-col">
                        <div className="shrink-0 border-b border-gray-200 bg-gray-50 p-3">
                            <DateRangeFilter start={immediateActionStartDate} end={immediateActionEndDate} onChange={(start, end) => { setImmediateActionStartDate(start); setImmediateActionEndDate(end); }} />
                        </div>

                        {loadingImmediateAction ? (
                            <EmptyState>Memuat data...</EmptyState>
                        ) : immediateActionData.length === 0 ? (
                            <EmptyState>Tidak ada data Immediate Action.</EmptyState>
                        ) : (
                            <div className="min-h-0 flex-1 overflow-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="sticky top-0 z-10 bg-navy-700 text-xs uppercase tracking-wide text-white">
                                        <tr>
                                            <th className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">No.</th>
                                            <th className="whitespace-nowrap px-4 py-3">Tanggal</th>
                                            <th className="hidden whitespace-nowrap px-4 py-3 md:table-cell">Checking Time</th>
                                            <th className="w-[20%] whitespace-nowrap px-4 py-3">Defect Name</th>
                                            <th className="whitespace-nowrap px-4 py-3 text-center">Photo Defect</th>
                                            <th className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">Process</th>
                                            <th className="px-4 py-3 text-right">Qty Checking</th>
                                            <th className="px-4 py-3 text-right">Qty Defect</th>
                                            <th className="hidden w-[25%] px-4 py-3 sm:table-cell">Action Plan</th>
                                            <th className="hidden whitespace-nowrap px-4 py-3 text-center md:table-cell">Photo Action Plan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {immediateActionData.map((row, idx) => (
                                            <tr key={row.id} className="hover:bg-gray-50">
                                                <td className="hidden px-4 py-3 text-gray-500 lg:table-cell">{idx + 1}</td>
                                                <td className="whitespace-nowrap px-4 py-3 font-semibold text-gray-800">{formatDate(row.date)}</td>
                                                <td className="hidden px-4 py-3 text-gray-600 md:table-cell">{row.checkingTime}</td>
                                                <td className="break-words px-4 py-3 font-semibold text-gray-900">{row.defectName}</td>
                                                <td className="px-4 py-3 text-center">{photoLink(row.photoDefect, 'Foto defect')}</td>
                                                <td className="hidden px-4 py-3 text-xs text-gray-700 lg:table-cell">{row.processName}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-gray-700">{row.qtyChecking}</td>
                                                <td className="px-4 py-3 text-right font-bold tabular-nums text-danger">{row.qtyDefect}</td>
                                                <td className="hidden break-words px-4 py-3 text-xs text-gray-700 sm:table-cell">{row.actionPlan}</td>
                                                <td className="hidden px-4 py-3 text-center md:table-cell">{photoLink(row.photoAfterActionPlan, 'Foto action plan')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </Modal>
            )}
        </div>
    );
}
