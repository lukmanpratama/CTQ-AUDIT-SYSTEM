'use client';

import React, { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

const WIDTH = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-5xl', xl: 'max-w-7xl' };

/**
 * Dashboard dialog. A native <dialog> shown as a modal: Esc closes it, and the keyboard focus stays
 * inside while it is open and goes back where it was afterwards. A click on the backdrop closes it too.
 * Mount it only while it is open.
 */
export function Modal({ title, subtitle, onClose, size = 'md', fullHeight = false, children }: {
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    onClose: () => void;
    size?: keyof typeof WIDTH;
    fullHeight?: boolean;
    children: React.ReactNode;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    // A drag that starts inside and ends on the backdrop must not close the dialog
    const pressedBackdrop = useRef(false);
    const titleId = useId();

    // A layout effect, so close() runs while the dialog is still in the page and can give the focus back
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
        return () => dialog?.close();
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onCancel={e => { e.preventDefault(); onClose(); }}
            // The browser may close it on its own (Esc pressed twice): keep the page state in step
            onClose={() => { if (!dialogRef.current?.open) onClose(); }}
            onMouseDown={e => { pressedBackdrop.current = e.target === dialogRef.current; }}
            onClick={e => { if (pressedBackdrop.current && e.target === dialogRef.current) onClose(); }}
            className={`m-auto w-[95vw] ${WIDTH[size]} ${fullHeight ? 'h-[90vh]' : ''} max-h-[90vh] overflow-hidden rounded-lg bg-white p-0 text-left text-gray-900 shadow-2xl backdrop:bg-black/50`}
        >
            <div className={`flex max-h-[90vh] flex-col ${fullHeight ? 'h-full' : ''}`}>
                <div className="flex shrink-0 items-start justify-between gap-3 border-b-4 border-gold-500 bg-navy-700 px-4 py-3 text-white">
                    <div className="min-w-0">
                        <h2 id={titleId} className="text-base font-bold uppercase tracking-wide">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-sm text-navy-100">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Tutup" className="shrink-0 rounded-md p-1.5 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500">
                        <X className="h-5 w-5" aria-hidden />
                    </button>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">{children}</div>
            </div>
        </dialog>
    );
}
