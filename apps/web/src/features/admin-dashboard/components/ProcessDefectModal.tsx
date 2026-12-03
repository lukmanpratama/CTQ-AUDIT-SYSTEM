'use client';

import React from 'react';
import { formatRate } from '../../../lib/format-rate';
import { Modal } from '../../../components/dashboard/Modal';
import { Panel, StatTile } from '../../../components/dashboard/Panel';

interface DefectItem {
    defectName: string;
    qtyDefect: number;
}

interface ProcessData {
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
    /** USP of the process (RQC: setup USP, TQC: USP Classification) */
    usp?: string | null;
    /** CTQ classification (RQC: master process CTQ, TQC: CTQ Type) */
    ctq?: string | null;
}

interface ProcessDefectModalProps {
    process: ProcessData;
    onClose: () => void;
}

function Classification({ label, value }: { label: string; value?: string | null }) {
    return (
        <span className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs">
            <span className="font-bold text-navy-700">{label}:</span>
            <span className={value ? 'font-semibold text-gray-800' : 'text-gray-500'}>{value || 'Not set'}</span>
        </span>
    );
}

export function ProcessDefectModal({ process, onClose }: ProcessDefectModalProps) {
    const maxDefect = Math.max(...process.defects.map(d => d.qtyDefect), 1);

    const allDefects = [...process.defects];

    const maxXAxis = Math.ceil(maxDefect * 1.3) || 8;

    return (
        <Modal title={process.processName} onClose={onClose}>
            <div className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap gap-2">
                    <Classification label="USP" value={process.usp} />
                    <Classification label="CTQ" value={process.ctq} />
                </div>

                <div className="grid grid-cols-3 gap-3">
                    <StatTile label="Defect Rate" value={formatRate(process.defectRate)} tone="defect" />
                    <StatTile label="Total Checking" value={process.totalChecking} />
                    <StatTile label="Total Defect" value={process.totalDefect} tone="defect" />
                </div>

                <Panel title="Detail Defect">
                    <div className="space-y-2">
                        {allDefects.map((d, idx) => (
                            <div key={idx} className="flex items-center gap-3">
                                <div className="w-[40%] truncate text-right text-xs font-medium uppercase text-gray-700" title={d.defectName}>
                                    {d.defectName}
                                </div>
                                <div className="flex flex-1 items-center gap-1.5">
                                    {d.qtyDefect > 0 ? (
                                        <>
                                            <div className="h-5 min-w-[4px] rounded-r-sm bg-danger" style={{ width: `${(d.qtyDefect / maxXAxis) * 100}%` }} />
                                            <span className="text-xs font-bold tabular-nums text-danger">{d.qtyDefect}</span>
                                        </>
                                    ) : (
                                        <>
                                            <div className="h-5 w-1 rounded-sm bg-gray-300" />
                                            <span className="text-xs text-gray-500">0</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                    {/* X Axis */}
                    <div className="mt-3 flex justify-between pl-[40%] text-xs text-gray-500">
                        <span>0</span>
                        <span>{Math.round(maxXAxis / 2)}</span>
                        <span>{maxXAxis}</span>
                    </div>
                </Panel>
            </div>
        </Modal>
    );
}
