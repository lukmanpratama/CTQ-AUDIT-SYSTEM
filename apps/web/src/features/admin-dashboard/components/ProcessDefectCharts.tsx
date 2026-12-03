'use client';

import React, { useState, useEffect } from 'react';
import { apiClient } from '../../../lib/api-client';
import { ProcessDefectModal } from './ProcessDefectModal';
import { useDataRefresh } from '../../../lib/use-data-refresh';
import { formatAxisRate, formatRate } from '../../../lib/format-rate';
import { Modal } from '../../../components/dashboard/Modal';
import { EmptyState } from '../../../components/dashboard/Panel';
import { COLOR } from '../../../lib/dashboard-theme';

interface DefectItem {
    defectName: string;
    qtyDefect: number;
}

interface ProcessItem {
    processName: string;
    setupProcessId: string;
    defectRate: number;
    totalDefect: number;
    totalChecking: number;
    defects: DefectItem[];
    qtyCheckingMorning: number;
    qtyCheckingAfternoon: number;
    qtyDefectMorning: number;
    qtyDefectAfternoon: number;
    usp?: string | null;
    ctq?: string | null;
}

interface AreaItem {
    areaName: string;
    processes: ProcessItem[];
}

const AREA_ORDER = ['CUTTING', 'SEWING', 'ASSEMBLY'];

// One x-axis scale per section (RQC / TQC), just above the largest rate, so small rates still show as
// readable bars (1,88% on a 0-2,5% axis instead of a 0-10% one) and panels stay comparable.
const NICE_STEPS = [0.5, 1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100];
function sectionScale(areas: AreaItem[]): number {
    const max = Math.max(0, ...areas.flatMap(a => a.processes.map(p => p.defectRate || 0)));
    if (max <= 0) return 1;
    const target = max * 1.15;
    return NICE_STEPS.find(s => s >= target) ?? Math.ceil(target / 10) * 10;
}

function AreaPanel({ area, onProcessClick, baseColor, scaleMax }: { area: AreaItem; onProcessClick: (proc: ProcessItem) => void; baseColor: string; scaleMax: number }) {
    const maxRate = scaleMax;

    return (
        <div className="flex-1 border border-gray-200 rounded-lg relative pt-3 pb-7 bg-white overflow-hidden flex flex-col md:min-w-[250px]">
            <h3 className="text-center text-sm font-bold uppercase tracking-wide text-navy-700 mb-2">{area.areaName}</h3>
            {/* Rows share the panel height (36-72px each), so a few processes fill the panel instead of sitting at the top */}
            <div className="flex-1 flex flex-col gap-1 px-2 overflow-y-auto min-h-0">
                {area.processes.length === 0 ? (
                    <EmptyState>No process data</EmptyState>
                ) : (
                    area.processes.map((proc, idx) => (
                        <div
                            key={idx}
                            className="flex items-center flex-[1_0_auto] min-h-[36px] py-1 cursor-pointer hover:bg-navy-50 rounded transition-colors group"
                            onClick={() => onProcessClick(proc)}
                            title={`Click to view details: ${proc.processName}`}
                        >
                            <div className="w-[45%] text-xs font-semibold leading-tight text-right text-gray-700 uppercase break-words pr-2 group-hover:text-navy-700 transition-colors">
                                {proc.processName}
                            </div>
                            <div className="flex-1 flex items-center h-full border-l border-gray-300">
                                <div
                                    className="h-7 rounded-r-sm transition-all group-hover:opacity-80"
                                    style={{
                                        width: proc.defectRate > 0 ? `${Math.max((proc.defectRate / maxRate) * 85, 1)}%` : '0px',
                                        backgroundColor: proc.defectRate > 0 ? baseColor : COLOR.axis
                                    }}
                                />
                                {proc.defectRate > 0 ? (
                                    <span className="text-sm font-bold text-gray-700 ml-1.5 leading-none whitespace-nowrap group-hover:text-navy-700">
                                        {formatRate(proc.defectRate)}
                                    </span>
                                ) : (
                                    <span className="text-sm font-bold ml-1.5 leading-none text-gray-500">{formatRate(0)}</span>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>
            {/* X-axis (the bar area is 85% wide so the value label always fits beside the longest bar) */}
            <div className="absolute bottom-2 left-0 right-0 flex justify-between text-xs text-gray-500 ml-[45%] pl-2 pr-[15%]">
                <span>0%</span><span>{formatAxisRate(maxRate / 2)}</span><span>{formatAxisRate(maxRate)}</span>
            </div>
        </div>
    );
}

export function ProcessDefectCharts({ modelId, startDate, endDate, cell }: { modelId?: string, startDate?: string, endDate?: string, cell?: string }) {
    const [areas, setAreas] = useState<AreaItem[]>([]);
    const [tqcAreas, setTqcAreas] = useState<AreaItem[]>([]);
    const [tqcOverallStats, setTqcOverallStats] = useState<any>(null);
    const [rqcOverallStats, setRqcOverallStats] = useState<any>(null);
    const [setupAreas, setSetupAreas] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedProcess, setSelectedProcess] = useState<ProcessItem | null>(null);
    const [summaryModal, setSummaryModal] = useState<{ type: 'RQC' | 'TQC', stats: any } | null>(null);

    // Reload when someone adds / changes data
    const { refreshKey } = useDataRefresh();
    useEffect(() => {
        if (!modelId) {
            setLoading(false);
            return;
        }

        const fetchData = async () => {
            try {
                let url = `/rqc/process-defects?modelId=${modelId}`;
                if (startDate) url += `&startDate=${startDate}`;
                if (endDate) url += `&endDate=${endDate}`;
                if (cell) url += `&cell=${encodeURIComponent(cell)}`;

                const [res, treeRes] = await Promise.all([
                    apiClient.get(url) as any,
                    apiClient.get(`/ctq-setup/models/${modelId}/tree`) as any
                ]);

                if (res && res.areas) {
                    setAreas(res.areas);
                }
                if (res && res.tqcAreas) {
                    setTqcAreas(res.tqcAreas);
                }
                if (res) {
                    setTqcOverallStats(res.tqcOverallStats || null);
                    setRqcOverallStats(res.rqcOverallStats || null);
                }
                if (treeRes && treeRes.areas) {
                    setSetupAreas(treeRes.areas.map((a: any) => a.masterArea.area));
                }
            } catch (err) {
                console.error('Failed to fetch process defects:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [modelId, startDate, endDate, cell, refreshKey]);

    // Organize areas into setup area order
    const getArea = (name: string): AreaItem => {
        return areas.find(a => a.areaName.toUpperCase() === name.toUpperCase()) || { areaName: name, processes: [] };
    };

    const displayAreas = setupAreas.length > 0
        ? setupAreas.map(name => getArea(name))
        : areas; // Fallback if no tree found
    const rqcScale = sectionScale(displayAreas);
    const tqcScale = sectionScale(tqcAreas);

    if (loading) {
        return (
            <EmptyState className="h-full">Memuat data...</EmptyState>
        );
    }

    return (
        <>
            <div className="flex flex-col gap-4 lg:h-full lg:min-h-0 lg:flex-row lg:gap-6 lg:overflow-hidden">
                {/* RQC Section */}
                <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-[3] lg:overflow-hidden lg:border-r-2 lg:border-gray-100 lg:pr-2">
                    <button
                        type="button"
                        className="bg-gold-500 text-navy-700 text-center font-bold text-base py-1 rounded-md shrink-0 mb-2 hover:bg-gold-600 transition-colors"
                        onClick={() => rqcOverallStats && setSummaryModal({ type: 'RQC', stats: rqcOverallStats })}
                        title="Click to view RQC overall stats"
                    >
                        RQC
                    </button>
                    {displayAreas.length === 0 ? (
                        <EmptyState>No CTQ Areas configured for this model.</EmptyState>
                    ) : (
                        <div className="custom-scrollbar flex flex-col gap-2 pb-2 md:grid md:grid-flow-col md:auto-cols-[minmax(250px,1fr)] md:overflow-x-auto lg:min-h-0 lg:flex-1">
                            {displayAreas.map((area, idx) => (
                                <AreaPanel
                                    key={idx}
                                    area={area}
                                    onProcessClick={(proc) => setSelectedProcess(proc)}
                                    baseColor={COLOR.gold}
                                    scaleMax={rqcScale}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {/* TQC Section */}
                <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-[2] lg:overflow-hidden lg:pl-2">
                    <button
                        type="button"
                        className="bg-danger text-white text-center font-bold text-base py-1 rounded-md shrink-0 mb-2 hover:bg-red-700 transition-colors"
                        onClick={() => tqcOverallStats && setSummaryModal({ type: 'TQC', stats: tqcOverallStats })}
                        title="Click to view TQC overall stats"
                    >
                        TQC
                    </button>
                    {tqcAreas.length === 0 ? (
                        <EmptyState>No TQC Data uploaded for this model.</EmptyState>
                    ) : (
                        <div className="custom-scrollbar flex flex-col gap-2 pb-2 md:grid md:grid-flow-col md:auto-cols-[minmax(250px,1fr)] md:overflow-x-auto lg:min-h-0 lg:flex-1">
                            {tqcAreas.map((area, idx) => (
                                <AreaPanel
                                    key={`tqc-${idx}`}
                                    area={area}
                                    onProcessClick={(proc) => setSelectedProcess(proc)}
                                    baseColor={COLOR.defect}
                                    scaleMax={tqcScale}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Modal */}
            {selectedProcess && (
                <ProcessDefectModal
                    process={selectedProcess}
                    onClose={() => setSelectedProcess(null)}
                />
            )}

            {/* Summary KPI Modal */}
            {summaryModal && (
                <Modal title={`Summary ${summaryModal.type}`} size="sm" onClose={() => setSummaryModal(null)}>
                    <dl className="divide-y divide-gray-200 px-5 py-2">
                        {[
                            { label: 'Pass Rate', value: formatRate(summaryModal.stats?.passRate), tone: 'text-success' },
                            { label: 'Defect Rate', value: formatRate(summaryModal.stats?.defectRate), tone: 'text-danger' },
                            { label: 'Qty Checking', value: summaryModal.stats?.totalChecking?.toLocaleString('id-ID'), tone: 'text-navy-700' },
                            { label: 'Qty Defect', value: summaryModal.stats?.totalDefect?.toLocaleString('id-ID'), tone: 'text-danger' },
                        ].map(row => (
                            <div key={row.label} className="flex items-center justify-between gap-4 py-3">
                                <dt className="text-xs font-semibold uppercase text-gray-500">{row.label}</dt>
                                <dd className={`text-xl font-semibold tabular-nums ${row.tone}`}>{row.value}</dd>
                            </div>
                        ))}
                    </dl>
                </Modal>
            )}
        </>
    );
}
