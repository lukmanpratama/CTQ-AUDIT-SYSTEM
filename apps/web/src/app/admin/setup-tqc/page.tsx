'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import SearchInput from '../../../components/admin/SearchInput';
import SetupTqcTabs from '../../../components/admin/SetupTqcTabs';

type ModelRow = { setupModelId: string; label: string; isActive: boolean; tqcRows: number; defectNames: number; mapped: number };
type Usp = { uspId: string; uspName: string };
type DefectRow = { defectName: string; rows: number; qtyDefect: number; ctqType: string | null; uspId: string | null };
type ModelDetail = { setupModelId: string; label: string; usps: Usp[]; defects: DefectRow[] };

const NEW_USP = '__new__';

/**
 * Setup CTQ TQC: for each Setup CTQ model, the USP each TQC defect name belongs to. TQC rows reach
 * a model through their Model column (the same name as the Setup CTQ model). The dashboards then
 * show TQC defects under these USPs, next to the RQC processes of the same USP.
 */
export default function SetupTqcPage() {
    const [models, setModels] = useState<ModelRow[]>([]);
    const [modelSearch, setModelSearch] = useState('');
    const [selected, setSelected] = useState<string | null>(null);
    const [detail, setDetail] = useState<ModelDetail | null>(null);
    const [defectSearch, setDefectSearch] = useState('');
    const [onlyUnmapped, setOnlyUnmapped] = useState(false);
    const [loading, setLoading] = useState(true);
    const [detailLoading, setDetailLoading] = useState(false);
    const [error, setError] = useState('');
    // Per defect: saving / saved, for the little status next to the select
    const [status, setStatus] = useState<Record<string, 'saving' | 'saved'>>({});
    const [newUspFor, setNewUspFor] = useState<string | null>(null);
    const [newUspName, setNewUspName] = useState('');

    const loadModels = () => apiClient.get<ModelRow[]>('/tqc-usp-setup/models')
        .then(res => {
            setModels(res || []);
            // Start on the model with the most TQC data
            setSelected(prev => prev ?? [...(res || [])].sort((a, b) => b.tqcRows - a.tqcRows)[0]?.setupModelId ?? null);
        })
        .catch(e => setError(e?.message || 'Gagal memuat model'))
        .finally(() => setLoading(false));

    useEffect(() => { loadModels(); }, []);

    useEffect(() => {
        if (!selected) return;
        let cancelled = false;
        setDetailLoading(true);
        setStatus({});
        setNewUspFor(null);
        apiClient.get<ModelDetail>(`/tqc-usp-setup/models/${selected}`)
            .then(res => { if (!cancelled) { setDetail(res); setError(''); } })
            .catch(e => { if (!cancelled) setError(e?.message || 'Gagal memuat defect'); })
            .finally(() => { if (!cancelled) setDetailLoading(false); });
        return () => { cancelled = true; };
    }, [selected]);

    const shownModels = useMemo(() => {
        const words = modelSearch.toLowerCase().split(/\s+/).filter(Boolean);
        return models
            .filter(m => words.every(w => m.label.toLowerCase().includes(w)))
            .sort((a, b) => b.tqcRows - a.tqcRows || a.label.localeCompare(b.label));
    }, [models, modelSearch]);

    const shownDefects = useMemo(() => {
        const words = defectSearch.toLowerCase().split(/\s+/).filter(Boolean);
        return (detail?.defects || []).filter(d =>
            (!onlyUnmapped || !d.uspId) && words.every(w => d.defectName.toLowerCase().includes(w)));
    }, [detail, defectSearch, onlyUnmapped]);

    const save = async (defectName: string, body: { uspId?: string | null; uspName?: string }) => {
        setStatus(s => ({ ...s, [defectName]: 'saving' }));
        try {
            const res = await apiClient.put<{ uspId: string | null }>(`/tqc-usp-setup/models/${selected}`, { defectName, ...body });
            // A new USP name comes back as a new uspId: reload the model so its USP list has it
            if (body.uspName) {
                const fresh = await apiClient.get<ModelDetail>(`/tqc-usp-setup/models/${selected}`);
                setDetail(fresh);
            } else {
                setDetail(d => d && { ...d, defects: d.defects.map(x => x.defectName === defectName ? { ...x, uspId: res?.uspId ?? null } : x) });
            }
            setStatus(s => ({ ...s, [defectName]: 'saved' }));
            setModels(ms => ms.map(m => m.setupModelId === selected ? { ...m, mapped: countMapped(m, detail, defectName, res?.uspId ?? null) } : m));
        } catch (e: any) {
            setStatus(s => { const { [defectName]: _, ...rest } = s; return rest; });
            alert(e?.message || 'Gagal menyimpan USP');
        }
    };

    const onPick = (row: DefectRow, value: string) => {
        if (value === NEW_USP) { setNewUspFor(row.defectName); setNewUspName(''); return; }
        save(row.defectName, { uspId: value || null });
    };

    const submitNewUsp = (row: DefectRow) => {
        const name = newUspName.trim();
        if (!name) { setNewUspFor(null); return; }
        setNewUspFor(null);
        save(row.defectName, { uspName: name });
    };

    const current = models.find(m => m.setupModelId === selected);
    const mappedCount = detail?.defects.filter(d => d.uspId).length ?? 0;

    return (
        <div className="admin-page">
            <SetupTqcTabs />
            <div>
                <h1 className="admin-page-title">Setup CTQ TQC</h1>
                <p className="admin-page-subtitle">
                    Hubungkan nama defect TQC ke USP model. Data TQC masuk ke model lewat kolom Model (nama sama dengan model di Setup CTQ RQC).
                    Semua defect TQC dihitung di dashboard; USP di sini menentukan defect itu tampil di USP mana.
                </p>
            </div>

            {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

            <div className="admin-split grid grid-cols-1 md:grid-cols-[18rem_1fr] gap-4 md:min-h-0">
                {/* Models */}
                <div className="admin-table-card">
                    <div className="p-3 border-b border-gray-200">
                        <SearchInput value={modelSearch} onChange={setModelSearch} placeholder="Cari model" />
                    </div>
                    <div className="admin-table-scroll">
                        {loading ? (
                            <p className="p-4 text-sm text-gray-500">Memuat model...</p>
                        ) : shownModels.length === 0 ? (
                            <p className="p-4 text-sm text-gray-500">Model tidak ditemukan</p>
                        ) : (
                            <ul>
                                {shownModels.map(m => (
                                    <li key={m.setupModelId}>
                                        <button
                                            type="button"
                                            onClick={() => setSelected(m.setupModelId)}
                                            aria-current={m.setupModelId === selected ? 'true' : undefined}
                                            className={`w-full text-left px-3 py-2 border-b border-gray-100 transition-colors ${m.setupModelId === selected ? 'bg-navy-50' : 'hover:bg-gray-50'}`}
                                        >
                                            <div className={`text-sm truncate ${m.setupModelId === selected ? 'font-semibold text-navy-700' : 'text-gray-800'} ${m.isActive ? '' : 'opacity-60'}`} title={m.label}>{m.label}</div>
                                            <div className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
                                                {m.tqcRows > 0
                                                    ? <>{m.tqcRows.toLocaleString('id-ID')} baris TQC · USP {m.mapped}/{m.defectNames} defect</>
                                                    : <span className="text-gray-400">Tidak ada data TQC dengan nama ini</span>}
                                            </div>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>

                {/* Defects of the picked model */}
                <div className="admin-table-card">
                    <div className="flex flex-wrap items-center gap-3 p-3 border-b border-gray-200">
                        <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-navy-700 truncate">{current?.label ?? '-'}</div>
                            {detail && (
                                <div className="text-[11px] text-gray-500">
                                    {detail.defects.length} nama defect · {mappedCount} sudah punya USP · {detail.usps.length} USP di model ini
                                </div>
                            )}
                        </div>
                        <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
                            <input type="checkbox" checked={onlyUnmapped} onChange={e => setOnlyUnmapped(e.target.checked)} className="accent-navy-700" />
                            Hanya yang belum ada USP
                        </label>
                        <SearchInput value={defectSearch} onChange={setDefectSearch} placeholder="Cari defect" className="w-64" />
                    </div>
                    <div className="admin-table-scroll">
                        {detailLoading ? (
                            <p className="p-4 text-sm text-gray-500">Memuat defect...</p>
                        ) : !detail || detail.defects.length === 0 ? (
                            <p className="p-4 text-sm text-gray-500">
                                Belum ada defect TQC untuk model ini. Pastikan kolom Model di file TQC sama dengan nama model di Setup CTQ RQC.
                            </p>
                        ) : (
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-xs text-navy-700">
                                        <th className="px-3 py-2 font-semibold">Defect Name</th>
                                        <th className="px-3 py-2 font-semibold text-right w-20">Baris</th>
                                        <th className="px-3 py-2 font-semibold text-right w-24">Qty Defect</th>
                                        <th className="px-3 py-2 font-semibold w-40">CTQ Type</th>
                                        <th className="px-3 py-2 font-semibold w-72">USP</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {shownDefects.map(row => (
                                        <tr key={row.defectName} className="border-t border-gray-100 hover:bg-gray-50">
                                            <td className="px-3 py-1.5 text-gray-800">{row.defectName}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums text-gray-500">{row.rows.toLocaleString('id-ID')}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums font-semibold">{row.qtyDefect.toLocaleString('id-ID')}</td>
                                            <td className="px-3 py-1.5 text-xs text-gray-600">{row.ctqType ?? <span className="text-gray-400">-</span>}</td>
                                            <td className="px-3 py-1.5">
                                                <div className="flex items-center gap-1.5">
                                                    {newUspFor === row.defectName ? (
                                                        <input
                                                            autoFocus
                                                            value={newUspName}
                                                            onChange={e => setNewUspName(e.target.value)}
                                                            onKeyDown={e => {
                                                                if (e.key === 'Enter') submitNewUsp(row);
                                                                if (e.key === 'Escape') setNewUspFor(null);
                                                            }}
                                                            onBlur={() => submitNewUsp(row)}
                                                            placeholder="Nama USP baru, Enter"
                                                            maxLength={150}
                                                            className="admin-input h-8 text-xs"
                                                        />
                                                    ) : (
                                                        <select
                                                            value={row.uspId ?? ''}
                                                            onChange={e => onPick(row, e.target.value)}
                                                            disabled={status[row.defectName] === 'saving'}
                                                            className={`admin-input h-8 text-xs ${row.uspId ? '' : 'text-gray-400'}`}
                                                        >
                                                            <option value="">- Tanpa USP -</option>
                                                            {detail.usps.map(u => <option key={u.uspId} value={u.uspId}>{u.uspName}</option>)}
                                                            <option value={NEW_USP}>+ USP baru...</option>
                                                        </select>
                                                    )}
                                                    <span className="w-4 flex-shrink-0">
                                                        {status[row.defectName] === 'saving' && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
                                                        {status[row.defectName] === 'saved' && <Check className="w-4 h-4 text-success" />}
                                                    </span>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

/** The model list's "USP x/y" after one defect changed */
function countMapped(model: ModelRow, detail: ModelDetail | null, defectName: string, uspId: string | null) {
    if (!detail) return model.mapped;
    const before = detail.defects.find(d => d.defectName === defectName)?.uspId ?? null;
    return model.mapped + (before ? 0 : uspId ? 1 : 0) - (before && !uspId ? 1 : 0);
}
