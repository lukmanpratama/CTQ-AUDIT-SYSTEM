'use client';

import React, { useState, useEffect } from 'react';
import { apiClient } from '../../../lib/api-client';
import { formatWeek } from '../../../lib/format-date';
import { Modal } from '../../../components/dashboard/Modal';
import { EmptyState } from '../../../components/dashboard/Panel';

interface CapData {
    id: string;
    date: string;
    weekStr: string;
    areaName: string;
    processName: string;
    defectName: string;
    qtyDefect: number;
    rootCause: string;
    actionPlan: string;
    corrective: string;
    photoAfterActionPlan: string | null;
}

function Note({ label, text }: { label: string; text: string }) {
    return (
        <div>
            <span className="mb-1 block text-xs font-semibold uppercase text-gray-500">{label}</span>
            <p className="min-h-[40px] rounded-md bg-gray-50 p-2 text-sm leading-relaxed text-gray-800">{text}</p>
        </div>
    );
}

export function CapDefectTrendModal({ isOpen, onClose, modelId, startDate, endDate }: {
    isOpen: boolean;
    onClose: () => void;
    modelId?: string;
    startDate?: string;
    endDate?: string;
}) {
    const [capData, setCapData] = useState<CapData[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        const fetchCap = async () => {
            setLoading(true);
            try {
                let url = `/rqc/dashboard/cap-data?_=1`;
                if (modelId) url += `&modelId=${modelId}`;
                if (startDate) url += `&startDate=${startDate}`;
                if (endDate) url += `&endDate=${endDate}`;
                const res = await apiClient.get(url) as any;
                if (active && res && res.capData) {
                    setCapData(res.capData);
                }
            } catch (err) {
                console.error("Failed to load CAP data", err);
            } finally {
                if (active) setLoading(false);
            }
        };
        fetchCap();
        return () => { active = false; };
    }, [isOpen, modelId, startDate, endDate]);

    if (!isOpen) return null;

    return (
        <Modal title="CAP Defect Trend Data" size="lg" onClose={onClose}>
            {loading ? (
                <EmptyState className="h-40">Memuat data...</EmptyState>
            ) : capData.length === 0 ? (
                <EmptyState className="h-40">No CAP reports logged by RQC within this period.</EmptyState>
            ) : (
                <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
                    {capData.map((cap, i) => (
                        <div key={i} className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white">
                            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-3 py-2">
                                <div className="min-w-0">
                                    <span className="block text-sm font-bold uppercase text-navy-700">{cap.defectName}</span>
                                    <span className="text-xs text-gray-500">{cap.areaName} › {cap.processName}</span>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-0.5">
                                    <span className="rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-white">{cap.qtyDefect} QTY</span>
                                    <span className="text-xs text-gray-500">{formatWeek(cap.weekStr)}</span>
                                </div>
                            </div>
                            <div className="flex flex-1 flex-col gap-3 p-3">
                                <Note label="Root Cause" text={cap.rootCause || '-'} />
                                <Note label="Corrective Action" text={cap.corrective || cap.actionPlan || '-'} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </Modal>
    );
}
