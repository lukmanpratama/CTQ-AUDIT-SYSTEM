import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Open app pages send a heartbeat every minute while visible; a user is active while they keep coming */
export const ACTIVE_MS = 150_000;
/** Names and roles are read from master_user at most this often per NIK */
const USER_CACHE_MS = 5 * 60_000;

export type Presence = {
    nik: string;
    name: string;
    role: string;
    /** Path of the page last reported */
    page: string;
    mobile: boolean;
    /** Start of the current visit (reset after the user was away longer than ACTIVE_MS) */
    since: Date;
    lastSeen: Date;
};

const startOfToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
};

/**
 * Who has the app open, kept in memory: it only has to answer "who is using the app now / today",
 * and an API restart is caught up by the next heartbeats within a minute.
 */
@Injectable()
export class PresenceService {
    private readonly seen = new Map<string, Presence>();
    private readonly users = new Map<string, { user: { name: string; role: string } | null; at: number }>();

    constructor(private readonly prisma: PrismaService) { }

    /** Records a heartbeat; ignored for a NIK that is not an active user */
    async touch(nik: string, page: string, userAgent = '') {
        const user = await this.lookup(nik);
        if (!user) return false;
        const now = new Date();
        const prev = this.seen.get(nik);
        const since = prev && now.getTime() - prev.lastSeen.getTime() <= ACTIVE_MS ? prev.since : now;
        this.seen.set(nik, {
            nik, name: user.name, role: user.role, page: page.slice(0, 200),
            mobile: /Mobi|Android|iPhone|iPad/i.test(userAgent), since, lastSeen: now,
        });
        return true;
    }

    /** Everyone seen today, most recent first, with `active` for those still sending heartbeats */
    list() {
        const now = Date.now();
        const today = startOfToday().getTime();
        for (const [nik, p] of this.seen) if (p.lastSeen.getTime() < today) this.seen.delete(nik);
        return [...this.seen.values()]
            .sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime())
            .map(p => ({ ...p, active: now - p.lastSeen.getTime() <= ACTIVE_MS }));
    }

    private async lookup(nik: string) {
        const cached = this.users.get(nik);
        if (cached && Date.now() - cached.at < USER_CACHE_MS) return cached.user;
        const row = await this.prisma.masterUser.findUnique({ where: { nik }, select: { namaUser: true, role: true, isActive: true } });
        const user = row && row.isActive ? { name: row.namaUser, role: row.role } : null;
        if (this.users.size > 2000) this.users.clear(); // made-up NIKs must not grow it forever
        this.users.set(nik, { user, at: Date.now() });
        return user;
    }
}
