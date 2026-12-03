'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../lib/api-client';
import { ChevronDown, Search, ArrowRight } from 'lucide-react';
import { modelLabel } from '../../lib/model-label';
import { PageHeader } from '../../components/dashboard/PageHeader';

export default function DashboardViewPage() {
    const router = useRouter();
    const [models, setModels] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedModel, setSelectedModel] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const fetchFilters = async () => {
            setLoading(true);
            setLoadError('');
            // Retry a few times: right after a restart the API can take a while to come up
            const delays = [0, 2000, 4000, 8000];
            for (let attempt = 0; attempt < delays.length; attempt++) {
                if (delays[attempt]) await new Promise(r => setTimeout(r, delays[attempt]));
                if (cancelled) return;
                try {
                    const res = await apiClient.get('/rqc/filters') as any;
                    if (cancelled) return;
                    setModels(res?.models || []);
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
        fetchFilters();
        return () => { cancelled = true; };
    }, [reloadKey]);

    const filteredModels = models.filter(m =>
        modelLabel(m).toLowerCase().includes(searchQuery.toLowerCase())
    );

    const handleProceed = () => {
        if (!selectedModel) return;
        // Proceed to new dedicated model dashboard route
        router.push(`/model-dashboard?modelId=${selectedModel}`);
    };

    const selectedModelName = modelLabel(models.find(m => m.setupModelId === selectedModel)) || 'Select a Model';

    return (
        <main className="flex min-h-[calc(100vh-2rem)] flex-col bg-gray-50 fit:min-h-[calc(100dvh-1.25rem)]">
            <PageHeader title="Dashboard CTQ Audit" onBack={() => router.push('/login')} />

            <div className="flex flex-1 items-center justify-center p-4">
                {/* No overflow-hidden here: it cut the model list off at the card's bottom edge */}
                <div className="relative z-20 w-full max-w-lg rounded-lg border border-gray-200 bg-white p-8">
                    <div className="mb-6 text-center">
                        <img src="/parkland-logo.jfif" alt="Parkland Logo" className="mx-auto mb-3 h-20 w-32 object-contain mix-blend-multiply" />
                        <p className="text-sm text-gray-600">Select a shoe model to view inspection insights</p>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <span id="model-label" className="mb-2 block text-sm font-semibold text-gray-700">Model CTQ Audit</span>

                            {/* Custom Dropdown */}
                            <div className="relative">
                                <button
                                    type="button"
                                    aria-describedby="model-label"
                                    aria-expanded={isDropdownOpen}
                                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                    onKeyDown={e => { if (e.key === 'Escape') setIsDropdownOpen(false); }}
                                    className="flex h-11 w-full items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-3 text-left hover:border-navy-400 focus:outline-none focus:ring-1 focus:ring-navy-700"
                                >
                                    <span className={`truncate font-medium ${selectedModel ? 'text-gray-900' : 'text-gray-500'}`}>
                                        {loading ? 'Loading models...' : selectedModelName}
                                    </span>
                                    <ChevronDown className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} aria-hidden />
                                </button>

                                {isDropdownOpen && (
                                    <div
                                        className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-gray-200 bg-white shadow-lg"
                                        onKeyDown={e => { if (e.key === 'Escape') setIsDropdownOpen(false); }}
                                    >
                                        <div className="relative border-b border-gray-200 p-2">
                                            <Search className="absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
                                            <input
                                                type="text"
                                                aria-label="Search model"
                                                placeholder="Search model..."
                                                className="admin-input pl-9"
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                autoFocus
                                            />
                                        </div>
                                        <div className="max-h-60 space-y-1 overflow-y-auto p-2">
                                            {filteredModels.length === 0 ? (
                                                <div className="px-4 py-3 text-center text-sm text-gray-500">No models found</div>
                                            ) : (
                                                filteredModels.map((model) => (
                                                    <button
                                                        type="button"
                                                        key={model.setupModelId}
                                                        onClick={() => {
                                                            setSelectedModel(model.setupModelId);
                                                            setIsDropdownOpen(false);
                                                            setSearchQuery('');
                                                        }}
                                                        className={`w-full rounded-md px-3 py-2 text-left text-sm font-medium ${selectedModel === model.setupModelId
                                                            ? 'bg-gold-50 text-navy-700'
                                                            : 'text-gray-700 hover:bg-gray-100'
                                                            }`}
                                                    >
                                                        {modelLabel(model)}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                            {loadError && (
                                <div role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2">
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
                        </div>

                        <button type="button" onClick={handleProceed} disabled={!selectedModel} className="admin-btn admin-btn-primary h-11 w-full font-semibold">
                            View Dashboard
                            <ArrowRight className="h-4 w-4" aria-hidden />
                        </button>
                    </div>
                </div>
            </div>

            {/* Click outside overlay */}
            {isDropdownOpen && (
                <div
                    className="fixed inset-0 z-10"
                    onClick={() => setIsDropdownOpen(false)}
                ></div>
            )}
        </main>
    );
}
