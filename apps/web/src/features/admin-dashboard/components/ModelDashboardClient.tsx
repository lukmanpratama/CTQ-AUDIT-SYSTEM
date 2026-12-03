'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../../lib/api-client';
import { DashboardKpiSidebar } from './DashboardKpiSidebar';
import { DailyPassRateChart } from './DailyPassRateChart';
import { WeeklyDefectRateChart } from './WeeklyDefectRateChart';
import { ProcessDefectCharts } from './ProcessDefectCharts';
import { CapDefectTrendModal } from './CapDefectTrendModal';
import { modelLabel } from '../../../lib/model-label';
import { roundRate } from '../../../lib/format-rate';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter, SelectFilter } from '../../../components/dashboard/Filters';

// The other dashboards of a model
const MODEL_PAGES = [
    { label: 'Defect CTQ', path: 'defect-ctq' },
    { label: 'CTQ', path: 'ctq' },
    { label: 'RQC Inline', path: 'rqc-inline' },
    { label: 'TQC EOL', path: 'tqc-eol' },
];

export function ModelDashboardClient({ searchParams }: { searchParams: any }) {
    const router = useRouter();
    const modelId = searchParams?.modelId;

    const [modelName, setModelName] = useState("LOADING...");
    const [modelPicture, setModelPicture] = useState("/parkland-logo.jfif");
    const [auditFile, setAuditFile] = useState<string | null>(null);

    // Dynamic KPI Data
    const [ctqKpis, setCtqKpis] = useState<any[]>([]);
    const [totalPassRate, setTotalPassRate] = useState<number>(0);
    const [passRateRqc, setPassRateRqc] = useState<number>(0);
    const [passRateTqc, setPassRateTqc] = useState<number>(0);
    const [defectRateRqc, setDefectRateRqc] = useState<number>(0);
    const [defectRateTqc, setDefectRateTqc] = useState<number>(0);

    // False until the first load has finished, so empty cards don't claim there is no data
    const [loaded, setLoaded] = useState(false);

    // Trend Data
    const [dailyTrend, setDailyTrend] = useState<any[]>([]);
    const [weeklyTrend, setWeeklyTrend] = useState<any[]>([]);
    const [baseWeeklyTrend, setBaseWeeklyTrend] = useState<any[]>([]);

    // Date Filter State
    const [globalStartDate, setGlobalStartDate] = useState<string>('');
    const [globalEndDate, setGlobalEndDate] = useState<string>('');
    const [activeFilter, setActiveFilter] = useState<{ type: 'day' | 'week', label: string, start: string, end: string } | null>(null);

    // Modals
    const [isCapModalOpen, setIsCapModalOpen] = useState(false);

    // Factory/Cell Filter State
    const [availableFactoryCells, setAvailableFactoryCells] = useState<string[]>([]);
    const [globalCell, setGlobalCell] = useState<string>('');

    const changeDateRange = (start: string, end: string) => {
        setGlobalStartDate(start);
        setGlobalEndDate(end);
        setActiveFilter(null); // reset cross filter when global changes
    };

    // Reload when someone adds / changes data
    const { refreshKey } = useDataRefresh();
    useEffect(() => {
        if (!modelId) return;

        // Fetch Model Base Data
        const fetchModel = async () => {
            try {
                const res = await apiClient.get(`/ctq-setup/models/${modelId}/tree`) as any;
                if (res && res.model) {
                    setModelName(modelLabel(res.model) || "UNKNOWN MODEL");
                    if (res.model.picture) {
                        setModelPicture(res.model.picture);
                    }
                    if (res.model.internalAuditFile) {
                        setAuditFile(res.model.internalAuditFile);
                    }
                }
            } catch (error) {
                console.error("Failed to load model details:", error);
                setModelName("ERROR LOADING MODEL");
            }
        };

        // Fetch Analytics KPIs for this model
        const fetchDashboardData = async () => {
            try {
                let kpiUrl = `/rqc/kpis?modelId=${modelId}`;
                let trendsUrl = `/rqc/trends?modelId=${modelId}`;

                // Trends ONLY use global dates
                if (globalStartDate) trendsUrl += `&startDate=${globalStartDate}`;
                if (globalEndDate) trendsUrl += `&endDate=${globalEndDate}`;

                // Process Charts & KPIs use activeFilter if active
                const activeStart = activeFilter ? activeFilter.start : globalStartDate;
                const activeEnd = activeFilter ? activeFilter.end : globalEndDate;

                if (activeStart) kpiUrl += `&startDate=${activeStart}`;
                if (activeEnd) kpiUrl += `&endDate=${activeEnd}`;
                if (globalCell) {
                    kpiUrl += `&cell=${encodeURIComponent(globalCell)}`;
                    trendsUrl += `&cell=${encodeURIComponent(globalCell)}`;
                }

                // Only the cells are used here; the full header list is heavy
                const headersUrl = `/rqc/header-cells?modelId=${modelId}`;

                const [resKpis, resTrends, headersRes] = await Promise.all([
                    apiClient.get(kpiUrl) as any,
                    apiClient.get(trendsUrl) as any,
                    apiClient.get<any[]>(headersUrl)
                ]);

                // Populate availableFactoryCells globally
                const uniqueCells = new Set<string>();
                (headersRes || []).forEach((h: any) => {
                    const c = (h.cell || '').trim();
                    if (c) uniqueCells.add(c);
                });
                setAvailableFactoryCells(Array.from(uniqueCells).sort());

                if (resKpis) {
                    setCtqKpis(resKpis.ctqKpis || []);
                }
                if (resTrends) {
                    const dTrend = resTrends.dailyTrend || [];
                    const baseWTrend = resTrends.weeklyTrend || [];
                    setDailyTrend(dTrend);
                    setBaseWeeklyTrend(baseWTrend);
                }
            } catch (error) {
                console.error("Failed to fetch dashboard data:", error);
            } finally {
                setLoaded(true);
            }
        };

        fetchModel();
        fetchDashboardData();
    }, [modelId, globalStartDate, globalEndDate, activeFilter, globalCell, refreshKey]);

    // Recalculate totalPassRate, RQC/TQC pass rates & defect rates when activeFilter changes
    useEffect(() => {
        if (!dailyTrend || dailyTrend.length === 0) return;

        let filteredData = dailyTrend;
        if (activeFilter) {
            const startTime = new Date(activeFilter.start + 'T00:00:00').getTime();
            const endTime = new Date(activeFilter.end + 'T23:59:59').getTime();
            filteredData = dailyTrend.filter((d: any) => {
                // Ensure correct local time parsing by appending noon so it's not shifted over date boundaries
                const dt = new Date(d.date + ' 12:00:00').getTime();
                return dt >= startTime && dt <= endTime;
            });
        }

        if (filteredData.length > 0) {
            let sumDefectRqc = 0;
            let sumDefectTqc = 0;
            let sumPassRate = 0;

            filteredData.forEach((d: any) => {
                sumDefectRqc += (d.defectRateRqc || 0);
                sumDefectTqc += (d.defectRate || 0);
                sumPassRate += (d.passRate || 0);
            });

            const count = filteredData.length;
            const avgDefRqc = sumDefectRqc / count;
            const avgDefTqc = sumDefectTqc / count;
            const overall = sumPassRate / count;

            setTotalPassRate(roundRate(overall));
            setPassRateRqc(roundRate(100 - avgDefRqc));
            setPassRateTqc(roundRate(100 - avgDefTqc));
            setDefectRateRqc(roundRate(avgDefRqc));
            setDefectRateTqc(roundRate(avgDefTqc));
        }

        // Recompute Weekly Trend from filteredData dynamically
        if (baseWeeklyTrend.length > 0) {
            const getWeekStr = (d: Date) => {
                const shortMonth = d.toLocaleString('en-US', { month: 'short' });
                const year = d.getFullYear();
                const day = d.getDate();
                const w = Math.ceil(day / 7);
                return `${shortMonth} ${year} W ${w > 4 ? 4 : w}`;
            };

            const weeklyAggregator = new Map<string, { sum: number, count: number }>();
            filteredData.forEach((day: any) => {
                const parsedDate = new Date(day.date);
                if (!isNaN(parsedDate.getTime())) {
                    const weekStr = getWeekStr(parsedDate);

                    if (!weeklyAggregator.has(weekStr)) {
                        weeklyAggregator.set(weekStr, { sum: 0, count: 0 });
                    }
                    weeklyAggregator.get(weekStr)!.sum += (day.avgDefectRate || 0);
                    weeklyAggregator.get(weekStr)!.count += 1;
                }
            });

            const computedWTrend = baseWeeklyTrend.map((w: any) => {
                if (weeklyAggregator.has(w.week)) {
                    const stats = weeklyAggregator.get(w.week)!;
                    const defectRate = stats.count > 0 ? (stats.sum / stats.count) : 0;
                    return { ...w, defectRate: roundRate(defectRate) };
                }
                return { ...w, defectRate: 0 };
            });

            setWeeklyTrend(computedWTrend);
        }
    }, [activeFilter, dailyTrend, baseWeeklyTrend]);

    return (
        <div
            className="w-full bg-white text-gray-900 font-sans flex flex-col lg:h-[calc(100vh-24px)] lg:min-h-[560px] lg:overflow-auto fit-page"
        >
            <div className="flex-1 flex flex-col lg:min-h-0">
                <PageHeader title="Dashboard CTQ Audit" highlight={modelName} onBack={() => router.push('/dashboard-view')} />

                {/* ===== TWO COLUMN MAIN CONTENT ===== */}
                {/* Phones and tablets: one column (the two wrappers dissolve and `order` sets the sequence) */}
                <div className="flex flex-col gap-3 p-3 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-4 lg:p-4 fit:gap-2 fit:p-2">

                    {/* LEFT COLUMN: Photo, CTQ types, KPIs, Weekly Chart */}
                    <div className="contents lg:flex lg:min-h-0 lg:w-[22%] lg:max-w-[300px] lg:shrink-0 lg:flex-col lg:gap-3 lg:overflow-hidden fit:gap-2">

                        {/* Model photo */}
                        <div className="order-2 w-full shrink-0 rounded-lg border border-gray-200 bg-white flex items-center justify-center p-3 lg:order-none fit:p-1.5">
                            <img
                                src={modelPicture}
                                alt={modelName}
                                className="w-[90%] object-contain"
                                style={{ maxHeight: 'min(140px, 13vh)' }}
                            />
                        </div>

                        {/* CTQ types and total pass rate */}
                        <div className="order-2 flex h-[380px] flex-col lg:order-none lg:h-auto lg:min-h-0 lg:flex-1">
                        <DashboardKpiSidebar
                            modelId={modelId}
                            ctqData={ctqKpis}
                            loading={!loaded}
                            passRate={totalPassRate}
                            passRateRqc={passRateRqc}
                            passRateTqc={passRateTqc}
                            defectRateRqc={defectRateRqc}
                            defectRateTqc={defectRateTqc}
                        />
                        </div>

                        {/* Weekly Defect Chart */}
                        <div className="order-4 relative h-[260px] min-w-0 shrink-0 lg:order-none lg:h-[35%]">
                            <WeeklyDefectRateChart
                                data={weeklyTrend}
                                loading={!loaded}
                                activeFilter={activeFilter}
                                onCapClick={() => setIsCapModalOpen(true)}
                                onWeekClick={(weekLabel) => {
                                    if (activeFilter && activeFilter.label === weekLabel) {
                                        setActiveFilter(null);
                                        return;
                                    }
                                    const match = weekLabel.match(/^(\w+)\s+(\d{4})\s+W\s+(\d)$/i);
                                    if (match) {
                                        const [, mStr, yStr, wStr] = match;
                                        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                                        const monthIndex = monthNames.findIndex(m => m.toLowerCase() === mStr.toLowerCase());
                                        if (monthIndex >= 0) {
                                            const year = parseInt(yStr, 10);
                                            const weekNum = parseInt(wStr, 10);
                                            const startDay = (weekNum - 1) * 7 + 1;
                                            const endDay = weekNum === 4 ? new Date(year, monthIndex + 1, 0).getDate() : Math.min(startDay + 6, new Date(year, monthIndex + 1, 0).getDate());
                                            const startD = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
                                            const endD = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
                                            setActiveFilter({ type: 'week', label: weekLabel, start: startD, end: endD });
                                        }
                                    }
                                }}
                            />
                        </div>
                    </div>

                    {/* RIGHT COLUMN: Nav bar + Daily Chart + Process Charts */}
                    <div className="contents lg:flex lg:min-h-0 lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-3 fit:gap-2">
                        {/* Filters on the left, the model's other dashboards on the right */}
                        <div className="order-1 flex flex-wrap items-center gap-2 shrink-0 lg:order-none">
                            <DateRangeFilter start={globalStartDate} end={globalEndDate} onChange={changeDateRange} />
                            <SelectFilter
                                label="Factory/Cell"
                                className="w-full sm:w-52"
                                value={globalCell}
                                onChange={setGlobalCell}
                                options={[{ value: '', label: 'Semua' }, ...availableFactoryCells.map(cell => ({ value: cell, label: cell }))]}
                            />
                            <nav aria-label="Dashboard model" className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto sm:flex-wrap">
                                {MODEL_PAGES.map(page => (
                                    <button
                                        key={page.path}
                                        type="button"
                                        onClick={() => router.push(modelId ? `/model-dashboard/${page.path}?modelId=${modelId}` : `/model-dashboard/${page.path}`)}
                                        className="admin-btn admin-btn-primary font-semibold uppercase"
                                    >
                                        {page.label}
                                    </button>
                                ))}
                            </nav>
                        </div>

                        {/* Daily Pass Rate Chart */}
                        <div className="order-3 h-[360px] overflow-hidden lg:order-none lg:h-auto lg:min-h-0 lg:flex-1">
                            <DailyPassRateChart
                                data={activeFilter?.type === 'week'
                                    ? dailyTrend.filter((d: any) => {
                                        const t = new Date(d.date).getTime();
                                        return t >= new Date(activeFilter.start + 'T00:00:00').getTime()
                                            && t <= new Date(activeFilter.end + 'T23:59:59').getTime();
                                    })
                                    : dailyTrend}
                                activeFilter={activeFilter}
                                loading={!loaded}
                                onClearFilter={() => setActiveFilter(null)}
                                onDateClick={(clickedDate) => {
                                    if (activeFilter && activeFilter.label === clickedDate) {
                                        setActiveFilter(null);
                                        return;
                                    }
                                    const parsed = new Date(clickedDate);
                                    if (!isNaN(parsed.getTime())) {
                                        const y = parsed.getFullYear();
                                        const m = String(parsed.getMonth() + 1).padStart(2, '0');
                                        const d = String(parsed.getDate()).padStart(2, '0');
                                        const formatted = `${y}-${m}-${d}`;
                                        setActiveFilter({ type: 'day', label: clickedDate, start: formatted, end: formatted });
                                    }
                                }}
                            />
                        </div>

                        {/* Process Defect Charts */}
                        <div className="order-5 rounded-lg border border-gray-200 p-2 lg:order-none lg:min-h-0 lg:flex-1 lg:overflow-hidden">
                            <ProcessDefectCharts
                                modelId={modelId}
                                startDate={activeFilter ? activeFilter.start : globalStartDate}
                                endDate={activeFilter ? activeFilter.end : globalEndDate}
                                cell={globalCell}
                            />
                        </div>
                    </div>
                </div>
            </div>
            {isCapModalOpen && (
                <CapDefectTrendModal
                    isOpen={isCapModalOpen}
                    onClose={() => setIsCapModalOpen(false)}
                    modelId={modelId}
                    startDate={globalStartDate}
                    endDate={globalEndDate}
                />
            )}
        </div>
    );
}
