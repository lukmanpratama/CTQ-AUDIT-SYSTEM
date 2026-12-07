import React from 'react';
import { ChevronDown } from 'lucide-react';

// Toolbar fields shared by the dashboards: a labelled dropdown and a date box.

export function FilterSelect({ label, value, options, onChange }: any) {
    return (
        <label className="admin-inline-field relative flex-1 min-w-[8.5rem] max-w-[13rem] cursor-pointer">
            <span className="text-gray-500 flex-shrink-0">{label}:</span>
            <select
                className="appearance-none bg-transparent font-medium text-gray-900 w-full min-w-0 h-full pr-5 focus:outline-none cursor-pointer truncate"
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                {options?.map((opt: any, idx: number) => (
                    <option key={idx} value={opt.value}>{opt.label}</option>
                ))}
            </select>
            <ChevronDown className="h-4 w-4 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </label>
    );
}

export function DateInput({ label, placeholder, value, onChange }: any) {
    return (
        <label className="admin-inline-field cursor-pointer">
            <span className="text-gray-500 flex-shrink-0">{label}</span>
            <input
                type="date"
                placeholder={placeholder}
                value={value}
                onChange={onChange}
                className="bg-transparent border-none outline-none w-32 text-gray-900 placeholder:text-gray-400 cursor-pointer"
            />
        </label>
    );
}
