'use client';

import React from 'react';

/** Card around a chart or a group of figures: one border, one radius, one title style. */
export function Panel({ title, action, children, className = '' }: {
    title?: React.ReactNode;
    action?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={`flex min-h-0 min-w-0 flex-col rounded-lg border border-gray-200 bg-white p-3 fit:p-2 ${className}`}>
            {(title || action) && (
                <div className="mb-2 flex min-h-[28px] shrink-0 fit:mb-1 fit:min-h-[24px] flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-navy-700">{title}</h3>
                    {action}
                </div>
            )}
            {children}
        </section>
    );
}

/** "Nothing here" and "loading" inside a card or a page. */
export function EmptyState({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return <div className={`flex flex-1 items-center justify-center p-6 text-center text-sm text-gray-500 ${className}`}>{children}</div>;
}

const TONE = { pass: 'text-success', defect: 'text-danger', neutral: 'text-navy-700' };

/** A labelled figure. */
export function StatTile({ label, value, tone = 'neutral', className = '' }: {
    label: React.ReactNode;
    value: React.ReactNode;
    tone?: keyof typeof TONE;
    className?: string;
}) {
    return (
        <div className={`flex min-h-0 flex-col justify-center gap-1 rounded-lg border border-gray-200 bg-white p-3 fit:gap-0 fit:px-3 fit:py-1.5 ${className}`}>
            <span className="text-xs font-semibold uppercase text-gray-500">{label}</span>
            <span className={`text-3xl font-semibold fit:text-2xl tabular-nums ${TONE[tone]}`}>{value}</span>
        </div>
    );
}
