'use client';

// Tells the API who has the app open and on which page (Dashboard Monitoring: "Pengguna aktif").
// A heartbeat goes out when a page opens, when the tab comes back into view, and every minute
// while it stays visible. Nothing is sent while signed out or while the tab is hidden.

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { getSession } from '../lib/session';

const BEAT_MS = 60_000;

function beat(page: string) {
    if (document.visibilityState !== 'visible') return;
    const session = getSession();
    if (!session?.nik) return;
    fetch('/api/monitoring/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nik: session.nik, page }),
        keepalive: true,
    }).catch(() => { /* offline or API restarting: the next beat tries again */ });
}

export function PresenceHeartbeat() {
    const pathname = usePathname() || '';

    useEffect(() => {
        beat(pathname);
        const timer = setInterval(() => beat(pathname), BEAT_MS);
        const onVisible = () => beat(pathname);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [pathname]);

    return null;
}
