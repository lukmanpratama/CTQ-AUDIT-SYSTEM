'use client';

import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

/** Title bar of every dashboard page: logo and title on the left, Back always at the top right. */
export function PageHeader({ title, highlight, onBack }: { title: string; highlight?: string; onBack: () => void }) {
    return (
        <header className="flex shrink-0 items-center gap-2 border-b-4 border-gold-500 bg-navy-700 px-3 py-2 text-white sm:gap-3 sm:px-4 fit:py-1">
            <BrandLogo size={36} />
            <h1 className="min-w-0 flex-1 text-sm font-bold uppercase leading-tight tracking-wide sm:truncate sm:text-lg md:text-xl">
                {title}
                {highlight && <span className="block text-gold-500 sm:ml-2 sm:inline">{highlight}</span>}
            </h1>
            <button
                type="button"
                onClick={onBack}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-white/30 px-3 text-sm sm:px-4 font-semibold transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
            >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
            </button>
        </header>
    );
}
