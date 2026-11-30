'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../lib/api-client';
import { ChevronDown, Search, ArrowRight, LayoutDashboard } from 'lucide-react';
import { modelLabel } from '../../lib/model-label';
import { BrandLogo } from '../../components/BrandLogo';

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
        <main className="min-h-[calc(100vh-2rem)] flex items-center justify-center bg-[#F9FAFB] relative">
            {/* Background Decorations: clipped in their own layer, so the model dropdown is never cut off */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-navy-100 rounded-full blur-3xl opacity-50"></div>
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-gold-100 rounded-full blur-3xl opacity-60"></div>
            </div>

            <div className="w-full max-w-lg relative z-20 px-4">
                {/* No overflow-hidden here: it cut the model list off at the card's bottom edge */}
                <div className="bg-white rounded-2xl shadow-xl border border-gray-100">
                    <div className="bg-gradient-to-br from-navy-50 to-white rounded-t-2xl px-8 py-6 text-center border-b border-gray-100">
                        <div className="mx-auto w-32 h-20 flex items-center justify-center mb-6">
                            <img src="/parkland-logo.jfif" alt="Parkland Logo" className="max-w-full max-h-full object-contain mix-blend-multiply" />
                        </div>
                        <h1 className="flex items-center justify-center gap-3 text-2xl font-extrabold text-navy-900 tracking-wide"><BrandLogo size={38} className="border border-navy-100" />DASHBOARD CTQ AUDIT</h1>
                        <p className="text-navy-600/70 text-sm mt-2 font-medium">Select a shoe model to view inspection insights</p>
                    </div>

                    <div className="p-8">
                        <div className="space-y-6">
                            <div className="relative">
                                <label className="block text-sm font-semibold text-gray-700 mb-2">
                                    Model CTQ Audit
                                </label>

                                {/* Custom Dropdown */}
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                        className="w-full text-left px-4 py-3.5 bg-white border border-gray-300 rounded-xl shadow-sm flex items-center justify-between hover:border-navy-400 focus:outline-none focus:ring-2 focus:ring-navy-500/20 transition-all"
                                    >
                                        <span className={`font-medium truncate ${selectedModel ? 'text-gray-900' : 'text-gray-400'}`}>
                                            {loading ? 'Loading models...' : selectedModelName}
                                        </span>
                                        <ChevronDown className={`h-5 w-5 text-gray-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                    </button>

                                    {isDropdownOpen && (
                                        <div className="absolute z-20 w-full mt-2 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                                            <div className="p-2 border-b border-gray-100">
                                                <div className="relative">
                                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                                                    <input
                                                        type="text"
                                                        placeholder="Search model..."
                                                        className="w-full pl-9 pr-4 py-2 bg-gray-50 border-none rounded-lg text-sm focus:ring-0"
                                                        value={searchQuery}
                                                        onChange={(e) => setSearchQuery(e.target.value)}
                                                        autoFocus
                                                    />
                                                </div>
                                            </div>
                                            <div className="max-h-60 overflow-y-auto p-2 space-y-1">
                                                {filteredModels.length === 0 ? (
                                                    <div className="px-4 py-3 text-sm text-gray-500 text-center">No models found</div>
                                                ) : (
                                                    filteredModels.map((model) => (
                                                        <button
                                                            key={model.setupModelId}
                                                            onClick={() => {
                                                                setSelectedModel(model.setupModelId);
                                                                setIsDropdownOpen(false);
                                                                setSearchQuery('');
                                                            }}
                                                            className={`w-full text-left px-4 py-2.5 rounded-lg text-sm font-medium transition-colors ${selectedModel === model.setupModelId
                                                                ? 'bg-navy-50 text-navy-700'
                                                                : 'text-gray-700 hover:bg-gray-50'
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
                                    <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2">
                                        <span className="text-xs text-red-700">{loadError}</span>
                                        <button
                                            type="button"
                                            onClick={() => setReloadKey(k => k + 1)}
                                            className="flex-shrink-0 text-xs font-semibold text-red-700 hover:text-red-900 underline"
                                        >
                                            Coba lagi
                                        </button>
                                    </div>
                                )}
                            </div>

                            <button
                                onClick={handleProceed}
                                disabled={!selectedModel}
                                className={`w-full py-3.5 px-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-md ${selectedModel
                                    ? 'bg-navy-600 hover:bg-navy-700 text-white shadow-navy-500/25 hover:shadow-lg hover:-translate-y-0.5'
                                    : 'bg-gray-100 text-gray-400 cursor-not-allowed shadow-none'
                                    }`}
                            >
                                View Dashboard
                                <ArrowRight className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="mt-8 text-center">
                            <button onClick={() => router.push('/login')} className="text-sm font-medium text-gray-500 hover:text-gray-800 transition-colors">
                                Back to CTQ Audit System
                            </button>
                        </div>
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
