'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../../lib/api-client';
import { formatRate } from '../../../lib/format-rate';
import { PageHeader } from '../../../components/dashboard/PageHeader';
import { DateRangeFilter } from '../../../components/dashboard/Filters';
import { EmptyState, StatTile } from '../../../components/dashboard/Panel';

interface CtqDetailProps {
    searchParams: any;
}

export function CtqDetailClient({ searchParams }: CtqDetailProps) {
    const router = useRouter();
    const modelId = searchParams?.modelId;
    const ctqType = searchParams?.ctqType || 'UNKNOWN CTQ';

    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [uspGroups, setUspGroups] = useState<any[]>([]);
    const [areas, setAreas] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchDetails = async () => {
        if (!modelId || !ctqType) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            let url = `/rqc/ctq-details?modelId=${modelId}&ctqType=${encodeURIComponent(ctqType)}`;
            if (startDate) url += `&startDate=${startDate}`;
            if (endDate) url += `&endDate=${endDate}`;

            const res = await apiClient.get(url) as any;
            if (res) {
                setUspGroups(res.uspGroups || []);
                setAreas(res.areas || []);
            }
        } catch (err) {
            console.error("Failed to fetch CTQ Details", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDetails();
    }, [modelId, ctqType, startDate, endDate]);

    // One process: its name over the pass rate and the defect rate
    const processCard = (proc: any, key: number, markUsp: boolean) => (
        <div key={key} className="flex w-full flex-col rounded-lg border border-gray-200 bg-white p-2">
            <div className="mb-2 px-1 text-center text-xs font-bold uppercase tracking-wide text-gray-900">
                {proc.processName}
                {markUsp && proc.isSellingPoint && <span className="text-gold-700"> - USP</span>}
            </div>
            <div className="flex gap-2">
                {[
                    { label: 'Pass Rate', value: proc.passRate, color: 'bg-success' },
                    { label: 'Defect Rate', value: proc.defectRate, color: 'bg-danger' },
                ].map(figure => (
                    <div key={figure.label} className={`flex flex-1 flex-col items-center rounded-md py-1 text-white ${figure.color}`}>
                        <span className="text-xs font-semibold uppercase">{figure.label}</span>
                        <span className="text-xl font-semibold tabular-nums">{formatRate(figure.value)}</span>
                    </div>
                ))}
            </div>
        </div>
    );

    const areaCard = (title: string, key: number | string, children: React.ReactNode) => (
        <div key={key} className="flex w-full flex-col overflow-hidden rounded-lg border border-gray-200 bg-white">
            <h2 className="border-b border-gray-200 bg-navy-50 py-2 text-center text-sm font-bold uppercase tracking-wide text-navy-700">{title}</h2>
            <div className="flex flex-col gap-3 p-3">{children}</div>
        </div>
    );

    // Processes without a USP are listed together at the bottom
    const unassignedAreas = areas.map(area => ({
        ...area,
        processes: area.processes.filter((p: any) => !p.uspName || p.uspName === '-')
    })).filter(area => area.processes.length > 0);

    return (
        <div className="flex min-h-[calc(100vh-2rem)] w-full flex-col bg-white font-sans">
            <PageHeader title={ctqType} onBack={() => router.back()} />

            <div className="flex flex-col gap-4 p-4">
                <div className="flex">
                    <DateRangeFilter start={startDate} end={endDate} onChange={(start, end) => { setStartDate(start); setEndDate(end); }} />
                </div>

                {loading ? (
                    <EmptyState className="h-40">Memuat data...</EmptyState>
                ) : (
                    /* Container that handles the USP columns side-by-side if multiple */
                    <div className={`grid w-full grid-cols-1 items-start gap-4 ${uspGroups.filter(u => u.name !== '-').length > 1 ? 'xl:grid-cols-2' : ''}`}>
                        {uspGroups.filter(u => u.name !== '-').map((usp: any, idx: number) => {
                            // Filter Areas to only include processes belonging to THIS USP
                            const filteredAreas = areas.map(area => {
                                return {
                                    ...area,
                                    processes: area.processes.filter((p: any) => p.uspName === usp.name)
                                };
                            }).filter(area => area.processes.length > 0);

                            // Calculate Mathematical Average (processes without input in the date range are excluded)
                            let totalProcs = 0;
                            let totalPassRate = 0;
                            let totalDefectRate = 0;
                            filteredAreas.forEach(area => {
                                area.processes.forEach((p: any) => {
                                    if (p.hasData === false) return;
                                    totalProcs++;
                                    totalPassRate += p.passRate;
                                    totalDefectRate += p.defectRate;
                                });
                            });

                            const avgPassRate = totalProcs > 0 ? totalPassRate / totalProcs : usp.passRate;
                            const avgDefectRate = totalProcs > 0 ? totalDefectRate / totalProcs : usp.defectRate;

                            return (
                                <div key={idx} className="flex w-full flex-col gap-4">
                                    {/* USP summary */}
                                    <div className="w-full overflow-hidden rounded-lg border border-gray-200">
                                        <h2 className="border-b-4 border-gold-500 bg-navy-700 py-2 text-center text-sm font-bold uppercase tracking-wide text-white">{usp.name}</h2>
                                        <div className="flex gap-3 p-3">
                                            <StatTile label={`Pass Rate ${usp.name}`} value={formatRate(avgPassRate)} tone="pass" className="flex-1" />
                                            <StatTile label={`Defect Rate ${usp.name}`} value={formatRate(avgDefectRate)} tone="defect" className="flex-1" />
                                        </div>
                                    </div>

                                    {/* Area Blocks for this specific USP */}
                                    {filteredAreas.map((area: any, aidx: number) =>
                                        areaCard(area.areaName, aidx, area.processes.map((proc: any, pidx: number) => processCard(proc, pidx, true)))
                                    )}
                                </div>
                            );
                        })}

                        {unassignedAreas.length > 0 && (
                            <div className="col-span-full flex w-full flex-col">
                                {areaCard('Proses Umum (Tanpa USP)', 'general', unassignedAreas.map((area: any, aidx: number) => (
                                    <div key={aidx} className="w-full">
                                        <div className="mb-2 border-b border-gray-200 pb-1 text-xs font-bold uppercase text-gray-500">{area.areaName}</div>
                                        <div className="flex flex-col gap-3">
                                            {area.processes.map((proc: any, pidx: number) => processCard(proc, pidx, false))}
                                        </div>
                                    </div>
                                )))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
