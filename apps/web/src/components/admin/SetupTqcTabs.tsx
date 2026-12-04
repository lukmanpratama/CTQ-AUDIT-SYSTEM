'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
    { href: '/admin/setup-tqc', label: 'USP per Defect (Model)' },
    { href: '/admin/setup-defect-tqc', label: 'CTQ Type per Defect' },
];

/** The two pages of the Setup CTQ TQC menu */
export default function SetupTqcTabs() {
    const pathname = usePathname();
    return (
        <nav className="flex gap-1 border-b border-gray-200" aria-label="Setup CTQ TQC">
            {TABS.map(t => {
                const active = pathname === t.href;
                return (
                    <Link
                        key={t.href}
                        href={t.href}
                        aria-current={active ? 'page' : undefined}
                        className={`-mb-px px-3 py-2 text-sm font-medium border-b-2 transition-colors ${active ? 'border-navy-700 text-navy-700' : 'border-transparent text-gray-500 hover:text-navy-700'}`}
                    >
                        {t.label}
                    </Link>
                );
            })}
        </nav>
    );
}
