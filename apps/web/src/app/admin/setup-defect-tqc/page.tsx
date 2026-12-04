'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import ColumnFilter, { ClearColumnFilters } from '../../../components/admin/ColumnFilter';
import SearchInput from '../../../components/admin/SearchInput';
import TablePager, { usePagination } from '../../../components/admin/TablePager';
import { SelectAllCheckbox, SelectCheckbox, SelectionBar, bulkFailureMessage, deleteInBatches, responseMessage, useRowSelection } from '../../../components/admin/RowSelect';
import { useColumnFilters } from '../../../lib/column-filters';
import SetupTqcTabs from '../../../components/admin/SetupTqcTabs';

const CTQ_TYPES = [
    'External Compliance',
    'Safety',
    'Function',
    'Durability',
    'Appearance',
    'Color',
    'Fit&Comfort',
];

interface SetupDefectTqc {
    setupDefectTqcId: number;
    defectName: string;
    ctqType: string;
}

export default function SetupDefectTqcPage() {
    const [data, setData] = useState<SetupDefectTqc[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);

    const [id, setId] = useState<number | null>(null);
    const [defectName, setDefectName] = useState('');
    const [ctqType, setCtqType] = useState(CTQ_TYPES[0]);
    const [errorMsg, setErrorMsg] = useState('');

    // Data table state (all client-side: the mapping list is small)
    const [search, setSearch] = useState('');

    // Header filters and sort (the CTQ Type filter used to be a dropdown above the table)
    const cf = useColumnFilters(data, {
        defectName: { get: d => d.defectName },
        ctqType: { get: d => d.ctqType },
    }, undefined, { initialSort: { key: 'defectName', dir: 'asc' } });

    // The search box on top of the header filters (cf.filtered is already sorted)
    const filtered = useMemo(() => {
        const words = search.toLowerCase().split(/\s+/).filter(Boolean);
        return cf.filtered.filter(item => words.every(w => item.defectName.toLowerCase().includes(w)));
    }, [cf.filtered, search]);

    const pager = usePagination(filtered, { initialSize: 50, resetKey: [search, cf.filters, cf.sort] });
    const { pageRows, firstIndex } = pager;

    // Ticked rows; a new search / filter / sort starts over, so "Hapus Terpilih" only reaches rows in the list
    const selection = useRowSelection();
    const [deletingBulk, setDeletingBulk] = useState(false);
    const { clear: clearSelection } = selection;
    useEffect(() => { clearSelection(); }, [search, cf.filters, cf.sort, clearSelection]);
    const pageIds = pageRows.map(r => String(r.setupDefectTqcId));

    const fetchData = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/tqc-setup-defect');
            const json = await res.json();
            setData(json);
        } catch (error) {
            console.error('Failed to fetch data', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleOpenNew = () => {
        setIsEditMode(false);
        setId(null);
        setDefectName('');
        setCtqType(CTQ_TYPES[0]);
        setErrorMsg('');
        setIsModalOpen(true);
    };

    const handleOpenEdit = (item: SetupDefectTqc) => {
        setIsEditMode(true);
        setId(item.setupDefectTqcId);
        setDefectName(item.defectName);
        setCtqType(item.ctqType);
        setErrorMsg('');
        setIsModalOpen(true);
    };

    const handleDelete = async (deleteId: number) => {
        if (!confirm('Are you sure you want to delete this mapping?')) return;
        try {
            const res = await fetch(`/api/tqc-setup-defect/${deleteId}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete');
            selection.setMany([String(deleteId)], false);
            fetchData();
        } catch (error) {
            alert(error);
        }
    };

    // The import reads the FIRST sheet only, so the data sheet must stay first and the reference sheet second.
    const downloadTemplate = () => {
        const sample = [
            { 'Defect Name': 'Broken Stitching', 'CTQ Type': 'Durability' },
            { 'Defect Name': 'Dirty Upper', 'CTQ Type': 'Appearance' },
            { 'Defect Name': 'Sole Separation', 'CTQ Type': 'Safety' },
        ];
        const ws = XLSX.utils.json_to_sheet(sample, { header: ['Defect Name', 'CTQ Type'] });
        ws['!cols'] = [{ wch: 40 }, { wch: 24 }];

        const ref = XLSX.utils.aoa_to_sheet([
            ['Valid CTQ Type'],
            ...CTQ_TYPES.map(t => [t]),
            [],
            ['Catatan:'],
            ['- Isi sheet "Defect TQC" saja; hapus baris contoh sebelum import.'],
            ['- Kolom "Defect Name" dan "CTQ Type" wajib diisi, dan CTQ Type harus persis salah satu nilai di atas.'],
            ['- Defect Name yang sudah ada akan diperbarui CTQ Type-nya.'],
        ]);
        ref['!cols'] = [{ wch: 90 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Defect TQC');
        XLSX.utils.book_append_sheet(wb, ref, 'CTQ Types');
        XLSX.writeFile(wb, 'SETUP_DEFECT_TQC_IMPORT_TEMPLATE.xlsx');
    };

    const handleBulkDelete = async () => {
        const ids = selection.ids;
        if (ids.length === 0) return;
        if (!confirm(`Are you sure you want to delete ${ids.length} selected mapping${ids.length > 1 ? 's' : ''}? This cannot be undone.`)) return;
        setDeletingBulk(true);
        try {
            const result = await deleteInBatches(ids, async id => {
                const res = await fetch(`/api/tqc-setup-defect/${id}`, { method: 'DELETE' });
                return res.ok ? null : responseMessage(res, `HTTP ${res.status}`);
            });
            // Start over: a row that failed (or that someone else already removed) must not stay counted
            selection.clear();
            const failure = bulkFailureMessage(result, 'mapping');
            if (failure) alert(failure);
            fetchData();
        } finally {
            setDeletingBulk(false);
        }
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setUploading(true);
        try {
            const data = await file.arrayBuffer();
            const workbook = XLSX.read(data, { type: 'array' });
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);

            const payload: any[] = [];
            let duplicateCount = 0;
            let invalidCount = 0;
            const seenDefects = new Set<string>();

            for (const row of json) {
                const rawDefectNameStr = row['Defect Name']?.toString();
                const rawCtqTypeStr = row['CTQ Type']?.toString();

                if (!rawDefectNameStr || !rawCtqTypeStr) {
                    invalidCount++;
                    continue;
                }

                const defectName = rawDefectNameStr.replace(/\s+/g, ' ').trim();
                const ctqType = rawCtqTypeStr.replace(/\s+/g, ' ').trim();

                if (defectName && ctqType) {
                    const lowerDefect = defectName.toLowerCase();
                    if (seenDefects.has(lowerDefect)) {
                        duplicateCount++;
                    } else {
                        seenDefects.add(lowerDefect);
                        payload.push({ defectName, ctqType });
                    }
                } else {
                    invalidCount++;
                }
            }

            if (payload.length === 0) {
                alert('No valid rows found to import! Make sure columns are "Defect Name" and "CTQ Type" and valid CTQ types are used.');
                return;
            }

            const res = await fetch('/api/tqc-setup-defect/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const errJson = await res.json();
                throw new Error(errJson.message || 'Failed to import bulk mappings');
            }

            let alertMessage = `Successfully imported ${payload.length} unique records.`;
            if (duplicateCount > 0 || invalidCount > 0) {
                alertMessage += `\n\nSkipped ${duplicateCount} exact duplicates.`;
                alertMessage += `\nSkipped ${invalidCount} invalid rows (missing columns or misspelled CTQ Types).`;
            }

            alert(alertMessage);
            fetchData();
        } catch (error: any) {
            alert(error.message);
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleClearAll = async () => {
        if (!confirm('WARNING: Are you sure you want to delete ALL data mappings? This cannot be undone.')) return;
        try {
            const res = await fetch('/api/tqc-setup-defect/bulk', { method: 'DELETE' });
            if (!res.ok) {
                const errJson = await res.json();
                throw new Error(errJson.message || 'Failed to clear all data');
            }
            alert('All mappings have been cleared.');
            selection.clear();
            fetchData();
        } catch (error: any) {
            alert(error.message);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');

        if (!defectName.trim()) {
            setErrorMsg('Defect Name is required');
            return;
        }

        const payload = { defectName: defectName.trim(), ctqType };

        try {
            const url = isEditMode ? `/api/tqc-setup-defect/${id}` : '/api/tqc-setup-defect';
            const method = isEditMode ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const errJson = await res.json();
                throw new Error(errJson.message || 'Failed to save');
            }

            setIsModalOpen(false);
            fetchData();
        } catch (error: any) {
            setErrorMsg(error.message);
        }
    };

    return (
        <div className="admin-page">
            <SetupTqcTabs />
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                    <h1 className="admin-page-title">Setup CTQ TQC</h1>
                    <p className="admin-page-subtitle">CTQ Type untuk setiap nama defect TQC (berlaku untuk semua model).</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={handleClearAll}
                        disabled={uploading || data.length === 0}
                        className="admin-btn admin-btn-danger"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        Clear All
                    </button>
                    <input
                        type="file"
                        ref={fileInputRef}
                        accept=".xlsx, .xls"
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                    <button onClick={downloadTemplate} className="admin-btn admin-btn-secondary">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                        Download Template
                    </button>
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="admin-btn admin-btn-secondary"
                    >
                        {uploading ? (
                            <>
                                <svg className="animate-spin h-4 w-4 text-gray-700" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                Importing...
                            </>
                        ) : (
                            <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                                Import Excel
                            </>
                        )}
                    </button>
                    <button onClick={handleOpenNew} className="admin-btn admin-btn-primary">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                        New Mapping
                    </button>
                </div>
            </div>

            <div className="admin-toolbar">
                <SearchInput value={search} onChange={setSearch} placeholder="Cari defect name..." className="admin-toolbar-half md:max-w-[calc(50%-0.375rem)]" />
            </div>

            <SelectionBar
                count={selection.count}
                noun="mapping"
                deleting={deletingBulk}
                onDelete={handleBulkDelete}
                onClear={selection.clear}
            />

            <div className="admin-table-card">
                <div className="admin-table-scroll">
                <table className="w-full text-sm text-left">
                    <thead className="text-xs text-gray-500 uppercase border-b">
                        <tr>
                            <th className="px-5 py-3 w-10"><SelectAllCheckbox ids={pageIds} selection={selection} /></th>
                            <th className="px-5 py-3 font-semibold w-14">No</th>
                            <th className="px-5 py-3 font-semibold"><ColumnFilter {...cf.bind('defectName', 'Defect Name (From TQC)')} /></th>
                            <th className="px-5 py-3 font-semibold"><ColumnFilter {...cf.bind('ctqType', 'CTQ Type Classification')} /></th>
                            <th className="px-5 py-3 font-semibold w-24 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="px-5 py-12 text-center text-gray-400 font-medium">Loading mappings...</td>
                            </tr>
                        ) : data.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="px-5 py-12 text-center text-gray-500">No defect mappings defined yet.</td>
                            </tr>
                        ) : filtered.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="px-5 py-12 text-center text-gray-500">No mappings match the search / filter.</td>
                            </tr>
                        ) : (
                            pageRows.map((item, i) => (
                                <tr key={item.setupDefectTqcId} className={selection.has(String(item.setupDefectTqcId)) ? 'bg-navy-50/50' : 'hover:bg-gray-50'}>
                                    <td className="px-5 py-3">
                                        <SelectCheckbox
                                            checked={selection.has(String(item.setupDefectTqcId))}
                                            onChange={() => selection.toggle(String(item.setupDefectTqcId))}
                                            label={`Pilih ${item.defectName}`}
                                        />
                                    </td>
                                    <td className="px-5 py-3 text-gray-400 text-xs">{firstIndex + i + 1}</td>
                                    <td className="px-5 py-3 text-gray-900 font-medium">{item.defectName}</td>
                                    <td className="px-5 py-3">
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-navy-100 text-navy-800">
                                            {item.ctqType}
                                        </span>
                                    </td>
                                    <td className="px-5 py-3 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <button onClick={() => handleOpenEdit(item)} className="text-gray-400 hover:text-navy-600 transition-colors p-1" title="Edit">
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                            </button>
                                            <button onClick={() => handleDelete(item.setupDefectTqcId)} className="text-gray-400 hover:text-red-500 transition-colors p-1" title="Delete">
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
                </div>

                <TablePager
                    page={pager.page}
                    pageSize={pager.pageSize}
                    total={pager.total}
                    onPage={pager.setPage}
                    onPageSize={pager.setPageSize}
                    noun="mapping"
                    extra={filtered.length !== data.length ? (
                        <>
                            <span className="text-gray-400">(difilter dari {data.length})</span>
                            <ClearColumnFilters count={cf.activeCount} onClear={cf.clearAll} />
                        </>
                    ) : undefined}
                />
            </div>

            {/* Modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-700/50 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                            <h2 className="text-lg font-bold text-gray-900">{isEditMode ? 'Edit Mapping' : 'New Defect Mapping'}</h2>
                            <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                        </div>
                        <form onSubmit={handleSave} className="p-6">
                            {errorMsg && (
                                <div className="mb-4 bg-red-50 border border-red-200 text-red-600 text-sm px-3 py-2 rounded-md">
                                    {errorMsg}
                                </div>
                            )}

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Defect Name</label>
                                    <input
                                        type="text"
                                        value={defectName}
                                        onChange={(e) => setDefectName(e.target.value)}
                                        placeholder="e.g. Broken Stitching"
                                        className="w-full h-10 px-3 border border-gray-300 rounded-md shadow-sm focus:ring-1 focus:ring-navy-700 focus:border-navy-700 text-sm"
                                        autoFocus
                                    />
                                    <p className="mt-1 text-xs text-gray-500">Enter the exact name as it appears in TQC Excel reports.</p>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">CTQ Type</label>
                                    <select
                                        value={ctqType}
                                        onChange={(e) => setCtqType(e.target.value)}
                                        className="w-full h-10 px-3 border border-gray-300 rounded-md shadow-sm focus:ring-1 focus:ring-navy-700 focus:border-navy-700 text-sm bg-white"
                                    >
                                        {CTQ_TYPES.map(type => (
                                            <option key={type} value={type}>{type}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="mt-8 flex justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-navy-700 text-white text-sm font-medium rounded-md hover:bg-navy-600 transition-colors shadow-sm"
                                >
                                    {isEditMode ? 'Save Changes' : 'Create Mapping'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
