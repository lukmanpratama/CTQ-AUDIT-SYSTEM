'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../lib/api-client';
import { Search, X } from 'lucide-react';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { ModelCard } from '../../features/rqc/components/ModelCard';

export default function DashboardViewPage() {
    const router = useRouter();
    const [models, setModels] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [loadError, setLoadError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const fetchModels = async () => {
            setLoading(true);
            setLoadError('');
            // Pictures and active flags come from the model setup; without them the cards just show no picture
            const setupPromise = apiClient.get('/ctq-setup/models').then((r: any) => (Array.isArray(r) ? r : [])).catch(() => [] as any[]);
            // Retry a few times: right after a restart the API can take a while to come up
            const delays = [0, 2000, 4000, 8000];
            for (let attempt = 0; attempt < delays.length; attempt++) {
                if (delays[attempt]) await new Promise(r => setTimeout(r, delays[attempt]));
                if (cancelled) return;
                try {
                    // Only models that have audits: the others would open an empty dashboard
                    const res = await apiClient.get('/rqc/filters') as any;
                    const setup = await setupPromise;
                    if (cancelled) return;
                    const setupById = new Map(setup.map((m: any) => [String(m.setupModelId), m]));
                    setModels((res?.models || []).map((m: any) => ({ ...(setupById.get(String(m.setupModelId)) as any), ...m })));
                    setLoading(false);
                    return;
                } catch (err: any) {
                    if (attempt === delays.length - 1) {
                        console.warn('Failed to fetch models:', err);
                        if (!cancelled) {
                            setLoadError(err?.message || 'Gagal memuat daftar model.');
                            setLoading(false);
                        }
                    }
                }
            }
        };
        fetchModels();
        return () => { cancelled = true; };
    }, [reloadKey]);

    const filteredModels = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return models;
        return models.filter(m =>
            m.modelName?.toLowerCase().includes(q) ||
            m.modelNo?.toLowerCase().includes(q) ||
            (m.articles || []).some((a: any) => a.article?.toLowerCase().includes(q))
        );
    }, [models, searchQuery]);

    const openDashboard = (model: any) => router.push(`/model-dashboard?modelId=${model.setupModelId}`);

    return (
        <main className="flex min-h-[calc(100vh-2rem)] flex-col bg-gray-50 fit:min-h-[calc(100dvh-1.25rem)]">
            <PageHeader title="Dashboard CTQ Audit" onBack={() => router.push('/login')} />

            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 fit:py-3">
                <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between fit:mb-3">
                    <div>
                        <h2 className="text-2xl font-bold text-navy-700">Select Model</h2>
                        <p className="text-sm text-gray-500">Choose a model to view its inspection dashboard.</p>
                    </div>
                    <div className="flex flex-col gap-1 sm:items-end">
                        <div className="relative w-full sm:w-72">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
                            <input
                                type="text"
                                aria-label="Search model"
                                placeholder="Search model..."
                                className="admin-input pl-9 pr-8"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:text-gray-700"
                                    aria-label="Clear search"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                        {!loading && models.length > 0 && (
                            <span className="text-xs text-gray-400">Showing {filteredModels.length} of {models.length} models</span>
                        )}
                    </div>
                </div>

                {loadError && (
                    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2">
                        <span className="text-xs text-red-700">{loadError}</span>
                        <button
                            type="button"
                            onClick={() => setReloadKey(k => k + 1)}
                            className="flex-shrink-0 text-xs font-semibold text-red-700 underline hover:text-red-900"
                        >
                            Coba lagi
                        </button>
                    </div>
                )}

                {loading ? (
                    <div className="flex justify-center py-20">
                        <span className="animate-pulse font-medium text-gray-500">Loading models...</span>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
                            {filteredModels.map(model => (
                                <ModelCard key={model.setupModelId} model={model} isSelected={false} onClick={openDashboard} />
                            ))}
                        </div>
                        {!loadError && filteredModels.length === 0 && (
                            <div className="mt-4 rounded-lg border border-gray-200 bg-white p-8 py-16 text-center">
                                <p className="text-base font-medium text-gray-500">
                                    {searchQuery ? `No models found matching "${searchQuery}"` : 'Belum ada model dengan data audit.'}
                                </p>
                            </div>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}
