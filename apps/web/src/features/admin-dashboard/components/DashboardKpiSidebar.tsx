'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import { formatRate, roundRate } from '../../../lib/format-rate';
import { COLOR } from '../../../lib/dashboard-theme';
import { Modal } from '../../../components/dashboard/Modal';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';

interface DashboardKpiSidebarProps {
    modelId?: string;
    ctqData?: any[];
    loading?: boolean;
    passRate?: number;
    passRateRqc?: number;
    passRateTqc?: number;
    defectRateRqc?: number;
    defectRateTqc?: number;
}

function MiniDonutRow({ label, value, color, textColor = color, maxVal = 100 }: { label: string; value: number; color: string; textColor?: string; maxVal?: number }) {
    const pct = Math.min((value / maxVal) * 100, 100);
    const radius = 16;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (pct / 100) * circumference;

    return (
        <div className="flex items-center gap-3">
            <svg width="44" height="44" viewBox="0 0 44 44" className="shrink-0" aria-hidden>
                <circle cx="22" cy="22" r={radius} fill="none" stroke={COLOR.grid} strokeWidth="5" />
                <circle
                    cx="22" cy="22" r={radius} fill="none"
                    stroke={color} strokeWidth="5" strokeLinecap="round"
                    strokeDasharray={circumference} strokeDashoffset={offset}
                    transform="rotate(-90 22 22)"
                    style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                />
            </svg>
            <span className="flex-1 text-sm font-semibold uppercase text-gray-600">{label}</span>
            <span className="text-base font-bold tabular-nums" style={{ color: textColor }}>{formatRate(value)}</span>
        </div>
    );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section>
            <h3 className="mb-3 border-b border-gray-200 pb-1 text-xs font-bold uppercase tracking-wide text-navy-700">{title}</h3>
            <div className="space-y-3">{children}</div>
        </section>
    );
}

export function DashboardKpiSidebar({
    ctqData = [],
    loading,
    passRate = 100,
    passRateRqc = 0,
    passRateTqc = 0,
    defectRateRqc = 0,
    defectRateTqc = 0,
    modelId
}: DashboardKpiSidebarProps) {
    const router = useRouter();
    const displayedPassRate = passRate;
    const avgDefectRate = roundRate((defectRateRqc + defectRateTqc) / 2);

    const data = [
        { name: 'Pass', value: displayedPassRate },
        { name: 'Defect', value: 100 - displayedPassRate },
    ];
    const COLORS = [COLOR.pass, COLOR.grid];

    const [isModalOpen, setIsModalOpen] = useState(false);

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* CTQ types: each opens its detail page */}
            <div className="flex shrink-0 flex-col gap-2">
                {ctqData.map((ctq: any, index: number) => (
                    <button
                        key={index}
                        type="button"
                        onClick={() => {
                            if (modelId) {
                                router.push(`/model-dashboard/ctq-detail?modelId=${modelId}&ctqType=${encodeURIComponent(ctq.label)}`);
                            }
                        }}
                        className="admin-btn admin-btn-primary h-11 w-full shrink-0 font-bold uppercase tracking-wide"
                        title="View CTQ Details"
                    >
                        {ctq.label}
                    </button>
                ))}

                {ctqData.length === 0 && <EmptyState className="py-4">{loading ? 'Memuat data...' : 'Tidak ada data tipe CTQ.'}</EmptyState>}
            </div>

            {/* Total Pass Rate Donut */}
            <Panel title="Total Pass Rate" className="flex-1">
                {/* Use aspect-ratio to keep the donut square and responsive */}
                <button
                    type="button"
                    className="flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center rounded-md hover:bg-gray-50"
                    onClick={() => setIsModalOpen(true)}
                    aria-label={`Total pass rate ${formatRate(displayedPassRate)}, lihat rincian`}
                    title="Lihat rincian pass rate"
                >
                    <span className="relative block" style={{ height: '100%', maxHeight: '200px', maxWidth: '100%', aspectRatio: '1/1', containerType: 'size' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={data}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius="70%"
                                    outerRadius="90%"
                                    startAngle={90}
                                    endAngle={-270}
                                    dataKey="value"
                                    stroke="none"
                                >
                                    {data.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                            </PieChart>
                        </ResponsiveContainer>
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="font-bold tabular-nums text-success" style={{ fontSize: 'max(12px, 14cqw)' }}>
                                {formatRate(displayedPassRate)}
                            </span>
                        </span>
                    </span>
                </button>
            </Panel>

            {isModalOpen && (
                <Modal title="Total Pass Rate Breakdown" onClose={() => setIsModalOpen(false)}>
                    <div className="space-y-5 p-5">
                        <Group title="Pass Rate">
                            <MiniDonutRow label="Overall Pass Rate" value={displayedPassRate} color={COLOR.pass} />
                            <MiniDonutRow label="Pass Rate RQC" value={passRateRqc} color={COLOR.navy} />
                            <MiniDonutRow label="Pass Rate TQC" value={passRateTqc} color={COLOR.navySoft} />
                        </Group>
                        <Group title="Defect Rate">
                            <MiniDonutRow label="Avg Defect Rate" value={avgDefectRate} color={COLOR.defect} maxVal={30} />
                            <MiniDonutRow label="Defect Rate RQC" value={defectRateRqc} color={COLOR.gold} textColor={COLOR.goldDark} maxVal={30} />
                            <MiniDonutRow label="Defect Rate TQC" value={defectRateTqc} color={COLOR.defect} maxVal={30} />
                        </Group>
                    </div>
                </Modal>
            )}
        </div>
    );
}
