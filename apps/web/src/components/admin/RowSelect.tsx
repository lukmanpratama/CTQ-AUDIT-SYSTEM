'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Row selection for the admin tables: a checkbox per row, one in the header for the rows on screen,
// and a red bar with "Hapus Terpilih" (the same as the Inspection Report's).

/**
 * Ticked rows of a table, by id (a string, whatever the row's key is). The selection survives
 * paging; a table clears it when its search, filters or sort change, so a bulk action never
 * reaches rows that are no longer in the list.
 */
export function useRowSelection() {
    const [selected, setSelected] = useState<Set<string>>(() => new Set());

    const toggle = useCallback((id: string) => setSelected(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    }), []);

    const setMany = useCallback((ids: string[], on: boolean) => setSelected(prev => {
        const next = new Set(prev);
        for (const id of ids) {
            if (on) next.add(id); else next.delete(id);
        }
        return next;
    }), []);

    const clear = useCallback(() => setSelected(prev => (prev.size ? new Set() : prev)), []);

    return useMemo(() => ({
        ids: [...selected],
        count: selected.size,
        has: (id: string) => selected.has(id),
        toggle,
        setMany,
        clear,
    }), [selected, toggle, setMany, clear]);
}
export type RowSelection = ReturnType<typeof useRowSelection>;

/** A checkbox that can show the "some rows ticked" state */
export function SelectCheckbox({ checked, indeterminate = false, onChange, label, disabled = false }: {
    checked: boolean;
    indeterminate?: boolean;
    onChange: () => void;
    /** Screen-reader name, e.g. "Pilih baris F4-10" */
    label: string;
    disabled?: boolean;
}) {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (ref.current) ref.current.indeterminate = indeterminate && !checked;
    }, [indeterminate, checked]);
    return (
        <input
            ref={ref}
            type="checkbox"
            checked={checked}
            onChange={onChange}
            disabled={disabled}
            aria-label={label}
            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer align-middle disabled:opacity-40 disabled:cursor-not-allowed"
        />
    );
}

/** Header checkbox: ticks or unticks every row of `ids` (the rows on screen) */
export function SelectAllCheckbox({ ids, selection, label = 'Pilih semua baris di halaman ini' }: {
    ids: string[];
    selection: RowSelection;
    label?: string;
}) {
    const ticked = ids.filter(id => selection.has(id)).length;
    const all = ids.length > 0 && ticked === ids.length;
    return (
        <SelectCheckbox
            checked={all}
            indeterminate={ticked > 0 && !all}
            disabled={ids.length === 0}
            label={label}
            onChange={() => selection.setMany(ids, !all)}
        />
    );
}

/** "N terpilih" with Batal pilih / Hapus Terpilih; hidden while nothing is ticked */
export function SelectionBar({ count, noun, deleting = false, onDelete, onClear, className = '' }: {
    count: number;
    /** What the rows are, e.g. "mapping" */
    noun: string;
    deleting?: boolean;
    onDelete: () => void;
    onClear: () => void;
    className?: string;
}) {
    if (count === 0) return null;
    return (
        <div role="status" className={`bg-red-50 border border-red-200 px-4 py-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2 ${className}`}>
            <span className="text-red-800 text-sm font-semibold">{count.toLocaleString()} {noun} terpilih</span>
            <div className="flex items-center gap-2">
                <button type="button" onClick={onClear} disabled={deleting} className="admin-btn admin-btn-secondary">
                    Batal pilih
                </button>
                <button type="button" onClick={onDelete} disabled={deleting} className="admin-btn bg-red-600 border-red-600 text-white hover:bg-red-700">
                    {deleting ? 'Menghapus...' : 'Hapus Terpilih'}
                </button>
            </div>
        </div>
    );
}

export type BulkResult = { done: string[]; failed: { id: string; message: string }[] };

/**
 * Deletes `ids` a few at a time (each delete is a DB transaction, so firing them all at once would
 * flood the API). `deleteOne` returns null when the row was deleted, otherwise the reason it was not;
 * a thrown error counts as a failure too.
 */
export async function deleteInBatches(ids: string[], deleteOne: (id: string) => Promise<string | null>, batch = 5): Promise<BulkResult> {
    const result: BulkResult = { done: [], failed: [] };
    for (let i = 0; i < ids.length; i += batch) {
        await Promise.all(ids.slice(i, i + batch).map(async id => {
            let error: string | null;
            try {
                error = await deleteOne(id);
            } catch (e: any) {
                error = e?.message || 'Gagal menghapus.';
            }
            if (error === null) result.done.push(id);
            else result.failed.push({ id, message: error });
        }));
    }
    return result;
}

/** Empty when everything was deleted; otherwise how many failed and why the first one did */
export const bulkFailureMessage = (r: BulkResult, noun: string) =>
    r.failed.length
        ? `${r.done.length} ${noun} terhapus, ${r.failed.length} gagal dihapus: ${r.failed[0].message}`
        : '';

/** The reason an API error response gives (Nest's `message`, a string or a list), or `fallback` */
export async function responseMessage(res: Response, fallback: string): Promise<string> {
    const body = await res.json().catch(() => null);
    const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    return typeof message === 'string' && message ? message : fallback;
}
