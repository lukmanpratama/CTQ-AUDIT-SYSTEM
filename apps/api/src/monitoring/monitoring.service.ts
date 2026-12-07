import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { missingFollowUp } from '../common/followup';
import { modelLabel } from '../common/model-match';
import { PresenceService } from './presence.service';

const DAYS = 7;
const RECENT = 15;
/** TQC rows inserted this close together belong to one import */
const IMPORT_GAP_MS = 5 * 60_000;

/** Local calendar day (the server's time zone, the factory's), as YYYY-MM-DD */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Activity = { type: 'audit' | 'finding' | 'followup' | 'tqc-import'; at: Date; title: string; detail: string; user?: string; status?: string; headerId?: string };

/**
 * Dashboard Monitoring (operational): who uses the app, what came in today, how far the follow-ups
 * of the findings are, what still needs action, and the latest activity. Not cached: it is "now".
 */
@Injectable()
export class MonitoringService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly presence: PresenceService,
    ) { }

    async overview() {
        const now = new Date();
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const from = new Date(today);
        from.setDate(from.getDate() - (DAYS - 1));
        const days = Array.from({ length: DAYS }, (_, i) => {
            const d = new Date(from);
            d.setDate(d.getDate() + i);
            return dayKey(d);
        });
        const todayKey = dayKey(today);
        const yesterdayKey = days[DAYS - 2];
        // Minutes to add to a UTC timestamp to get the server's local time (for grouping TQC rows by day in SQL)
        const offsetMinutes = -now.getTimezoneOffset();

        const [headers, recentHeaders, tqcDays, tqcLast, tqcBatches, findings] = await Promise.all([
            // RQC audits that came in over the last days, with their processes and defects
            this.prisma.rqcHeader.findMany({
                where: { createdAt: { gte: from } },
                select: { createdAt: true, rqcAreas: { select: { rqcProcesses: { select: { rqcInspections: { select: { qtyDefect: true } } } } } } },
            }),
            this.prisma.rqcHeader.findMany({
                orderBy: { createdAt: 'desc' },
                take: RECENT,
                select: {
                    rqcHeaderId: true, createdAt: true, checkingTime: true, cell: true,
                    factory: { select: { factory: true } },
                    setupModel: { select: { modelName: true, modelNo: true } },
                    inspector: { select: { namaUser: true } },
                },
            }),
            this.prisma.$queryRaw<{ day: string; records: number; defects: number }[]>`
                SELECT to_char((created_at AT TIME ZONE 'UTC') + make_interval(mins => ${offsetMinutes}::int), 'YYYY-MM-DD') AS day,
                       COUNT(*)::int AS records, COALESCE(SUM(qty_defect), 0)::float AS defects
                FROM tqc_report WHERE created_at >= ${from}
                GROUP BY 1`,
            this.prisma.tqcReport.aggregate({ _max: { createdAt: true } }),
            // Insert times of recent TQC rows, per minute, to show imports in the activity list
            this.prisma.$queryRaw<{ at: Date; records: number; defects: number }[]>`
                SELECT date_trunc('minute', created_at) AS at, COUNT(*)::int AS records, COALESCE(SUM(qty_defect), 0)::float AS defects
                FROM tqc_report WHERE created_at >= ${from}
                GROUP BY 1 ORDER BY 1 DESC LIMIT 200`,
            // Every finding (a defect needs a follow-up): few enough to read whole
            this.prisma.rqcInspection.findMany({
                where: { qtyDefect: { gt: 0 } },
                select: {
                    rqcInspectionId: true, status: true, qtyDefect: true, createdAt: true, updatedAt: true,
                    photoDefect: true, actionPlan: true, rootCause: true, corrective: true, photoAfterActionPlan: true,
                    masterDefect: { select: { defect: true } },
                    rqcProcess: {
                        select: {
                            setupProcess: { select: { masterProcess: { select: { process: true } } } },
                            rqcArea: {
                                select: {
                                    setupArea: { select: { masterArea: { select: { area: true } } } },
                                    rqcHeader: {
                                        select: {
                                            rqcHeaderId: true, date: true, cell: true,
                                            factory: { select: { factory: true } },
                                            setupModel: { select: { modelName: true, modelNo: true } },
                                            inspector: { select: { namaUser: true } },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            }),
        ]);

        // ── Inspection activity per day: RQC audits (with processes and defects) and TQC rows that came in
        const rqcByDay = new Map(days.map(d => [d, { audits: 0, processes: 0, defects: 0 }]));
        for (const h of headers) {
            const row = rqcByDay.get(dayKey(h.createdAt));
            if (!row) continue;
            row.audits++;
            for (const a of h.rqcAreas) for (const p of a.rqcProcesses) {
                row.processes++;
                row.defects += p.rqcInspections.reduce((s, i) => s + i.qtyDefect, 0);
            }
        }
        const tqcByDay = new Map(days.map(d => [d, { records: 0, defects: 0 }]));
        for (const t of tqcDays) {
            const row = tqcByDay.get(t.day);
            if (row) { row.records = Number(t.records); row.defects = Number(t.defects); }
        }
        const lastRqc = recentHeaders[0]?.createdAt ?? null;

        // ── Follow-up of the findings
        const items = findings.map(f => {
            const h = f.rqcProcess.rqcArea.rqcHeader;
            return {
                id: f.rqcInspectionId,
                headerId: h.rqcHeaderId,
                status: f.status === 'CAP' ? 'CAP' : 'IMMEDIATE_ACTION',
                defect: f.masterDefect.defect,
                qtyDefect: f.qtyDefect,
                model: modelLabel(h.setupModel),
                factory: h.factory?.factory ?? '',
                cell: h.cell ?? '',
                area: f.rqcProcess.rqcArea.setupArea.masterArea.area,
                process: f.rqcProcess.setupProcess.masterProcess.process,
                inspector: h.inspector?.namaUser ?? '',
                date: h.date,
                createdAt: f.createdAt,
                updatedAt: f.updatedAt,
                missing: missingFollowUp(f),
            };
        });
        const count = (list: typeof items) => ({ total: list.length, done: list.filter(i => i.missing.length === 0).length });
        const ia = items.filter(i => i.status === 'IMMEDIATE_ACTION');
        const cap = items.filter(i => i.status === 'CAP');
        const open = items
            .filter(i => i.missing.length > 0)
            // CAP first, then the oldest
            .sort((a, b) => (a.status === b.status ? a.createdAt.getTime() - b.createdAt.getTime() : a.status === 'CAP' ? -1 : 1));

        // ── Latest activity: audits, findings, completed follow-ups and TQC imports
        const activity: Activity[] = [];
        for (const h of recentHeaders) {
            activity.push({
                type: 'audit', at: h.createdAt, user: h.inspector?.namaUser ?? '', headerId: h.rqcHeaderId,
                title: `Audit RQC ${modelLabel(h.setupModel)}`,
                detail: [h.factory?.factory, h.cell, h.checkingTime].filter(Boolean).join(' · '),
            });
        }
        const byNewest = (a: { at: Date }, b: { at: Date }) => b.at.getTime() - a.at.getTime();
        for (const i of [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, RECENT)) {
            activity.push({
                type: 'finding', at: i.createdAt, user: i.inspector, status: i.status, headerId: i.headerId,
                title: `Temuan ${i.defect} (${i.qtyDefect})`,
                detail: [i.model, i.cell, i.process].filter(Boolean).join(' · '),
            });
        }
        // A completed follow-up is dated by its last change
        for (const i of items.filter(x => x.missing.length === 0 && x.updatedAt.getTime() - x.createdAt.getTime() > 60_000)
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, RECENT)) {
            activity.push({
                type: 'followup', at: i.updatedAt, user: i.inspector, status: i.status, headerId: i.headerId,
                title: `Follow-up ${i.status === 'CAP' ? 'CAP' : 'Immediate Action'} lengkap: ${i.defect}`,
                detail: [i.model, i.cell, i.process].filter(Boolean).join(' · '),
            });
        }
        // Rows inserted within a few minutes of each other are one import
        const imports: { at: Date; records: number; defects: number }[] = [];
        for (const b of tqcBatches) {
            const at = new Date(b.at);
            const last = imports[imports.length - 1];
            if (last && last.at.getTime() - at.getTime() <= IMPORT_GAP_MS) {
                last.records += Number(b.records);
                last.defects += Number(b.defects);
            } else {
                imports.push({ at, records: Number(b.records), defects: Number(b.defects) });
            }
        }
        for (const imp of imports.slice(0, RECENT)) {
            activity.push({
                type: 'tqc-import', at: imp.at,
                title: `Import TQC: ${imp.records.toLocaleString('id-ID')} record`,
                detail: `${Math.round(imp.defects).toLocaleString('id-ID')} defect`,
            });
        }

        const presence = this.presence.list();
        return {
            generatedAt: now,
            users: presence,
            activity: {
                days,
                today: todayKey,
                rqc: {
                    today: rqcByDay.get(todayKey)!,
                    yesterday: rqcByDay.get(yesterdayKey)!,
                    perDay: days.map(d => ({ date: d, ...rqcByDay.get(d)! })),
                    lastAt: lastRqc,
                },
                tqc: {
                    today: tqcByDay.get(todayKey)!,
                    yesterday: tqcByDay.get(yesterdayKey)!,
                    perDay: days.map(d => ({ date: d, ...tqcByDay.get(d)! })),
                    lastAt: tqcLast._max.createdAt,
                },
            },
            completion: {
                immediateAction: count(ia),
                cap: count(cap),
                today: count(items.filter(i => dayKey(i.createdAt) === todayKey)),
            },
            actionRequired: {
                immediateActionOpen: open.filter(i => i.status === 'IMMEDIATE_ACTION').length,
                capOpen: open.filter(i => i.status === 'CAP').length,
                items: open.slice(0, 50).map(({ updatedAt: _u, ...i }) => i),
            },
            recent: activity.sort(byNewest).slice(0, RECENT),
        };
    }
}
