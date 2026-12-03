'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    ResponsiveContainer,
    ReferenceLine,
    LabelList,
    Cell
} from 'recharts';
import { apiClient } from '../../../lib/api-client';
import { tqcRowMatchesModel } from '../../../lib/model-label';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { formatAxisRate, formatRate, roundRate } from '../../../lib/format-rate';
import { DAILY_DEFECT_LIMIT, scaleWithLimits } from '../../../lib/chart-scale';
import { ScrollableChart } from '../../../components/charts/ScrollableChart';
import { limitTag, OffScaleLimits } from '../../../components/charts/LimitLine';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter, SelectFilter, Tabs } from '../../../components/dashboard/Filters';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';
import { CHART_FONT, COLOR } from '../../../lib/dashboard-theme';

const barLabel = (color: string) => function BarLabel(props: any) {
    const { x, y, width, value } = props;
    return (
        <text x={x + width / 2} y={y - 8} fill={color} textAnchor="middle" fontSize={CHART_FONT} fontWeight={600}>
            {formatRate(value)}
        </text>
    );
};

function CtqDashboardInner() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const modelId = searchParams.get('modelId');

    const [mounted, setMounted] = useState(false);
    const [loading, setLoading] = useState(true);
    const [chartData, setChartData] = useState<any[]>([]);

    // Tab State
    const [activeTab, setActiveTab] = useState<'TQC' | 'RQC'>('TQC');

    // Filter states
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    // Factory/Cell state
    const [availableFactoryCells, setAvailableFactoryCells] = useState<string[]>([]);
    const [selectedFactoryCell, setSelectedFactoryCell] = useState<string>('');

    const handleTabChange = (tab: 'TQC' | 'RQC') => {
        if (tab !== activeTab) {
            setStartDate('');
            setEndDate('');
            setSelectedFactoryCell('');
            setActiveTab(tab);
        }
    };

    useEffect(() => {
        setMounted(true);
    }, []);

    // Reload when someone adds / changes data, keeping the current view on screen
    const { refreshKey, isBackgroundRefresh } = useDataRefresh();
    useEffect(() => {
        const background = isBackgroundRefresh();
        const fetchDashboardData = async () => {
            if (!modelId) {
                setLoading(false);
                return;
            }

            if (!background) setLoading(true);
            try {
                if (activeTab === 'TQC') {
                    // --- TQC LOGIC ---
                    const treeRes = await apiClient.get<any>(`/ctq-setup/models/${modelId}/tree`);
                    const setupModel = treeRes?.model;
                    const modelName = setupModel?.modelName;

                    if (!modelName) {
                        setChartData([]);
                        setAvailableFactoryCells([]);
                        setLoading(false);
                        return;
                    }

                    const tqcData = await apiClient.get<any[]>('/tqc/ASSEMBLY');

                    const modelTqcData = tqcData.filter(r => tqcRowMatchesModel(r, setupModel));

                    const uniqueLocs = new Set<string>();
                    modelTqcData.forEach(r => {
                        const loc = (r.cell || r.building || '').trim();
                        if (loc) uniqueLocs.add(loc);
                    });
                    setAvailableFactoryCells(Array.from(uniqueLocs).sort());

                    // CTQ Validation removed

                    const filtered = modelTqcData.filter(r => {
                        if (startDate || endDate) {
                            const rDate = new Date(r.date).getTime();
                            if (startDate && rDate < new Date(startDate).getTime()) return false;
                            if (endDate && rDate > new Date(endDate + 'T23:59:59').getTime()) return false;
                        }

                        if (selectedFactoryCell) {
                            const loc = (r.cell || r.building || '').trim();
                            if (loc !== selectedFactoryCell) return false;
                        }

                        return true;
                    });

                    // Pre-calculate Global TQC Total Checking precisely mapping to how initial dashboard computes it.
                    // Standard limit rule: 1 unique cell active in a day = 960 (120 checks * 8 hours).
                    const globalTqcUniqueChecks = new Map<string, number>();

                    filtered.forEach(r => {
                        const cellKey = (r.cell || r.building || 'no-cell').trim();
                        let dateKey = 'no-date';
                        if (r.date) {
                            try {
                                dateKey = new Date(r.date).toISOString().split('T')[0];
                            } catch (e) {
                                dateKey = r.date.toString();
                            }
                        }
                        const uniqueDayCellKey = `${dateKey}_${cellKey}`;
                        globalTqcUniqueChecks.set(uniqueDayCellKey, 960);
                    });

                    let globalTqcTotalChecking = 0;
                    globalTqcUniqueChecks.forEach(qty => globalTqcTotalChecking += qty);

                    // Track defects and their specific inspection rounds
                    const defectInstances: Record<string, { totalDefect: number }> = {};

                    filtered.forEach(r => {
                        if (!r.defectName) return;
                        const name = r.defectName.trim();

                        if (!defectInstances[name]) {
                            defectInstances[name] = { totalDefect: 0 };
                        }

                        // Add defect count
                        defectInstances[name].totalDefect += (r.qtyDefect || 0);
                    });

                    const calculated = Object.keys(defectInstances).map(name => {
                        const { totalDefect } = defectInstances[name];
                        const rate = globalTqcTotalChecking > 0 ? (totalDefect / globalTqcTotalChecking) * 100 : 0;
                        return { name, defectRate: roundRate(rate) };
                    });

                    calculated.sort((a, b) => b.defectRate - a.defectRate);
                    setChartData(calculated.slice(0, 25));

                } else {
                    // --- RQC LOGIC ---
                    let url = `/rqc/process-defects?modelId=${modelId}`;
                    if (startDate) url += `&startDate=${startDate}`;
                    if (endDate) url += `&endDate=${endDate}`;
                    if (selectedFactoryCell) url += `&cell=${encodeURIComponent(selectedFactoryCell)}`;

                    // Only the cells are used here; the full header list is heavy
                    const headersUrl = `/rqc/header-cells?modelId=${modelId}`;

                    const [rqcRes, headersRes] = await Promise.all([
                        apiClient.get<any>(url),
                        apiClient.get<any[]>(headersUrl)
                    ]);

                    const areas = rqcRes?.areas || [];

                    // Populate FACTORY/CELL Dropdown globally for this model based on headers
                    const uniqueCells = new Set<string>();
                    (headersRes || []).forEach((h: any) => {
                        const cell = (h.cell || '').trim();
                        if (cell) uniqueCells.add(cell);
                    });
                    setAvailableFactoryCells(Array.from(uniqueCells).sort());

                    const globalRqcTotalChecking = rqcRes?.rqcOverallStats?.totalChecking || 0;

                    const defectInstancesRqc: Record<string, { totalDefect: number }> = {};

                    areas.forEach((area: any) => {
                        area.processes?.forEach((proc: any) => {
                            proc.defects?.forEach((d: any) => {
                                if (!d.defectName) return;
                                const name = d.defectName.trim();
                                if (!defectInstancesRqc[name]) {
                                    defectInstancesRqc[name] = { totalDefect: 0 };
                                }
                                defectInstancesRqc[name].totalDefect += (d.qtyDefect || 0);
                            });
                        });
                    });

                    const calculated = Object.keys(defectInstancesRqc).map(name => {
                        const { totalDefect } = defectInstancesRqc[name];
                        const rate = globalRqcTotalChecking > 0 ? (totalDefect / globalRqcTotalChecking) * 100 : 0;
                        return { name, defectRate: roundRate(rate) };
                    });

                    calculated.sort((a, b) => b.defectRate - a.defectRate);
                    setChartData(calculated.slice(0, 25));
                }

            } catch (error) {
                console.error(`Failed to fetch ${activeTab} data for CTQ Dashboard`, error);
                setChartData([]);
            } finally {
                setLoading(false);
            }
        };

        fetchDashboardData();
    }, [modelId, startDate, endDate, activeTab, selectedFactoryCell, refreshKey]);

    // The axis follows the data, so small rates stay readable
    const defectAxis = scaleWithLimits(chartData.map(d => d.defectRate), [DAILY_DEFECT_LIMIT]);

    // TQC is red and RQC is gold, as on the model dashboard
    const barColor = activeTab === 'TQC' ? COLOR.defect : COLOR.gold;
    const labelColor = activeTab === 'TQC' ? COLOR.defect : COLOR.goldDark;

    return (
        <div className="min-h-[calc(100vh-2rem)] bg-white flex flex-col font-sans fit-page">
            <PageHeader title="CTQ" onBack={() => router.back()} />

            <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 flex flex-col gap-4 fit:min-h-0 fit:p-2 fit:gap-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Tabs
                        label="Sumber data"
                        items={[{ value: 'TQC', label: 'CTQ TQC EOL' }, { value: 'RQC', label: 'CTQ RQC Inline' }]}
                        value={activeTab}
                        onChange={tab => handleTabChange(tab as 'TQC' | 'RQC')}
                    />
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        <SelectFilter
                            label="Factory/Cell"
                            className="w-full sm:w-60"
                            value={selectedFactoryCell}
                            onChange={setSelectedFactoryCell}
                            options={[{ value: '', label: 'Semua' }, ...availableFactoryCells.map(cell => ({ value: cell, label: cell }))]}
                        />
                        <DateRangeFilter start={startDate} end={endDate} onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />
                    </div>
                </div>

                <Panel title="Defect Rate per Defect" className="flex-1 w-full min-h-[520px] fit:min-h-0">
                    {!mounted || loading ? (
                        <EmptyState>Memuat data {activeTab}...</EmptyState>
                    ) : chartData.length === 0 ? (
                        <EmptyState>
                            Belum ada data {activeTab} {activeTab === 'TQC' ? 'Assembly' : ''} untuk {modelId ? 'model ini' : 'rentang waktu yang dipilih'}.{modelId ? '' : ' Silakan pilih model terlebih dahulu.'}
                        </EmptyState>
                    ) : (
                        <>
                            <OffScaleLimits className="mb-2" axisMax={defectAxis.domain[1]} limits={[{ name: 'defect limit', value: DAILY_DEFECT_LIMIT }]} />
                            <div className="relative flex-1 min-h-[450px] fit:min-h-0">
                                <div className="absolute inset-0">
                                <ScrollableChart points={chartData.length} perPoint={48}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartData} margin={{ top: 24, right: 30, left: 60, bottom: 110 }}>
                                        <XAxis
                                            dataKey="name"
                                            tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                                            interval={0}
                                            angle={-35}
                                            textAnchor="end"
                                            axisLine={{ stroke: COLOR.axis }}
                                            tickLine={false}
                                            tickFormatter={(val) => val.length > 28 ? val.substring(0, 28) + '...' : val}
                                        />
                                        <YAxis
                                            tickFormatter={formatAxisRate}
                                            domain={defectAxis.domain}
                                            ticks={defectAxis.ticks}
                                            tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                                            axisLine={false}
                                            tickLine={false}
                                            width={50}
                                        />

                                        <ReferenceLine
                                            y={DAILY_DEFECT_LIMIT}
                                            stroke={COLOR.defect}
                                            strokeDasharray="5 5"
                                            label={limitTag(`DEFECT LIMIT >${DAILY_DEFECT_LIMIT}%`, COLOR.defect)}
                                        />

                                        <Bar dataKey="defectRate" fill={barColor} barSize={34}>
                                            <LabelList dataKey="defectRate" content={barLabel(labelColor)} />
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                                </ScrollableChart>
                                </div>
                            </div>
                        </>
                    )}
                </Panel>
            </main>
        </div>
    );
}

export default function CtqDashboardView() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><div className="text-gray-500">Loading...</div></div>}>
            <CtqDashboardInner />
        </Suspense>
    );
}
