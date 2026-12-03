'use client';

import React from 'react';
import { ChevronDown, X } from 'lucide-react';

// The filter controls of the dashboard pages. Fields use the admin pages' .admin-inline-field /
// .admin-btn classes (globals.css), so both sides of the app line up.

const dateInput = 'min-w-0 flex-1 cursor-pointer bg-transparent focus:outline-none sm:w-32 sm:flex-none';

/** From / to, applied as soon as a date is picked. */
export function DateRangeFilter({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
    return (
        <div role="group" aria-label="Rentang tanggal" className="admin-inline-field w-full sm:w-fit sm:shrink-0">
            <span className="hidden text-gray-500 sm:inline">Tanggal:</span>
            <input type="date" aria-label="Tanggal awal" value={start} onChange={e => onChange(e.target.value, end)} className={dateInput} />
            <span className="text-gray-400" aria-hidden>–</span>
            <input type="date" aria-label="Tanggal akhir" value={end} onChange={e => onChange(start, e.target.value)} className={dateInput} />
            {(start || end) && (
                <button type="button" onClick={() => onChange('', '')} aria-label="Hapus rentang tanggal" title="Hapus rentang tanggal" className="-mr-1 rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900">
                    <X className="h-4 w-4" aria-hidden />
                </button>
            )}
        </div>
    );
}

export function SelectFilter({ label, value, options, onChange, className = '' }: {
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
    className?: string;
}) {
    return (
        <label className={`admin-inline-field relative cursor-pointer ${className}`}>
            <span className="shrink-0 text-gray-500">{label}:</span>
            <select
                value={value}
                onChange={e => onChange(e.target.value)}
                className="h-full w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pr-6 font-medium focus:outline-none"
            >
                {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        </label>
    );
}

/** One row of choices; the current one is gold. */
export function Tabs({ label, items, value, onChange }: {
    label: string;
    items: { value: string; label: string }[];
    value: string | null;
    onChange: (value: string) => void;
}) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {items.map(item => {
                const active = item.value === value;
                return (
                    <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange(item.value)}
                        className={`admin-btn font-semibold uppercase ${active ? 'admin-btn-accent' : 'admin-btn-secondary'}`}
                    >
                        {item.label}
                    </button>
                );
            })}
        </div>
    );
}

/** The filter picked by clicking a chart, with the way to drop it. */
export function FilterChip({ children, onClear, className = '' }: { children: React.ReactNode; onClear: () => void; className?: string }) {
    return (
        <button
            type="button"
            onClick={onClear}
            title="Hapus filter"
            className={`inline-flex max-w-full items-center gap-1.5 rounded-md border border-gold-500 bg-gold-50 px-2 py-1 text-xs font-semibold text-navy-700 hover:bg-gold-100 ${className}`}
        >
            <span className="truncate">Filter: {children}</span>
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
    );
}
