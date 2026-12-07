import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MODEL_MATCH_SELECT, modelLabel, normalizeModelName, tqcWhereForModel } from '../common/model-match';
import { loadTqcUspLookup } from '../tqc-usp-setup/tqc-usp-setup.service';
import { isCtqTqcDefect, tqcDayCellChecking } from '../common/tqc-checking';

/**
 * Drill-down dimensions: a value picked from a ranking, donut or bar on the page. Compared with the
 * names the rankings return (trimmed, case ignored). Factory and process exist in RQC only, so an
 * active factory or process filter leaves TQC out; `area` is the RQC area and the TQC module.
 */
export const DRILL_KEYS = ['model', 'cell', 'area', 'process', 'defect', 'factory', 'ctq', 'usp'] as const;
export type DrillKey = typeof DRILL_KEYS[number];
export type AnalyticsFilters = { startDate?: string; endDate?: string; modelId?: string } & Partial<Record<DrillKey, string>>;
type Dims = Partial<Record<DrillKey, string>>;

/** One row of a "Top ..." ranking */
type Rank = { name: string; qtyDefect: number; qtyChecking: number; count: number };
type Trend = { date: string; qtyChecking: number; qtyDefect: number };

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : 'Unknown');
const norm = (s: string | null | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim();
const normKey = (s: string | null | undefined) => norm(s).toUpperCase();
/** True when no drill value is set for the dimension, or the value is it */
const matches = (value: string | null | undefined, want: string | undefined) => want === undefined || normKey(value) === want;

function parseDims(filters: AnalyticsFilters): Dims {
    const dims: Dims = {};
    for (const k of DRILL_KEYS) {
        const v = normKey(String(filters[k] ?? '').slice(0, 300));
        if (v) dims[k] = v;
    }
    return dims;
}

function parseDay(v: string | undefined) {
    if (!v) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`Date filter values are YYYY-MM-DD, got "${v}".`);
    return new Date(`${v}T00:00:00.000Z`);
}

/** Totals per name; `checking` is added once per unit (process / hour slot) by the caller */
class Ranker {
    private map = new Map<string, Rank>();
    add(name: string | null | undefined, qtyDefect: number, qtyChecking = 0, count = 0) {
        const n = norm(name);
        if (!n) return;
        const key = n.toUpperCase();
        const r = this.map.get(key) ?? { name: n, qtyDefect: 0, qtyChecking: 0, count: 0 };
        r.qtyDefect += qtyDefect;
        r.qtyChecking += qtyChecking;
        r.count += count;
        this.map.set(key, r);
    }
    setChecking(name: string, qtyChecking: number) {
        const r = this.map.get(norm(name).toUpperCase());
        if (r) r.qtyChecking = qtyChecking;
    }
    list(): Rank[] {
        return [...this.map.values()].sort((a, b) => b.qtyDefect - a.qtyDefect || b.count - a.count || a.name.localeCompare(b.name));
    }
}

/**
 * Dashboard Analytics: RQC and TQC figures for one period, with rankings (USP, CTQ, factory,
 * model, process, area, cell, defect) and a daily trend. Each source is returned on its own;
 * the page adds them together for its "RQC + TQC" view.
 */
@Injectable()
export class AnalyticsService {
    constructor(private readonly prisma: PrismaService) { }

    async overview(filters: AnalyticsFilters) {
        const gte = parseDay(filters.startDate);
        const lte = parseDay(filters.endDate);
        const date = gte || lte ? { ...(gte && { gte }), ...(lte && { lte }) } : undefined;
        let modelId: bigint | undefined;
        if (filters.modelId) {
            if (!/^\d+$/.test(filters.modelId)) throw new BadRequestException('modelId must be a number.');
            modelId = BigInt(filters.modelId);
        }
        const dims = parseDims(filters);
        const [rqc, tqc] = await Promise.all([this.rqc(date, modelId, dims), this.tqc(date, modelId, dims)]);
        return { rqc, tqc };
    }

    private async rqc(date: Prisma.DateTimeFilter | undefined, modelId: bigint | undefined, dims: Dims) {
        const headerWhere: Prisma.RqcHeaderWhereInput = { ...(date && { date }), ...(modelId !== undefined && { setupModelId: modelId }) };
        const all = await this.prisma.rqcProcess.findMany({
            where: { rqcArea: { rqcHeader: headerWhere } },
            select: {
                qtyChecking: true,
                rqcArea: {
                    select: {
                        setupArea: { select: { masterArea: { select: { area: true } } } },
                        rqcHeader: {
                            select: {
                                rqcHeaderId: true, date: true, cell: true,
                                factory: { select: { factory: true } },
                                setupModel: { select: { modelName: true, modelNo: true } },
                            },
                        },
                    },
                },
                setupProcess: {
                    select: { ctq: true, masterProcess: { select: { process: true } }, masterUsp: { select: { uspName: true } } },
                },
                rqcInspections: { select: { qtyDefect: true, status: true, masterDefect: { select: { defect: true } } } },
            },
        });

        // Process-level dimensions narrow the processes (and their checking); a defect narrows only
        // the defects counted, so its rate stays its share of everything checked
        const processes = all.filter(p => {
            const h = p.rqcArea.rqcHeader;
            return matches(modelLabel(h.setupModel), dims.model) && matches(h.cell, dims.cell)
                && matches(p.rqcArea.setupArea.masterArea.area, dims.area) && matches(p.setupProcess.masterProcess.process, dims.process)
                && matches(h.factory?.factory, dims.factory) && matches(p.setupProcess.ctq, dims.ctq)
                && matches(p.setupProcess.masterUsp?.uspName, dims.usp);
        });

        const r = { usp: new Ranker(), ctq: new Ranker(), factory: new Ranker(), model: new Ranker(), process: new Ranker(), area: new Ranker(), cell: new Ranker(), defect: new Ranker() };
        const trend = new Map<string, Trend>();
        const headers = new Set<string>();
        let qtyChecking = 0, qtyDefect = 0, capCount = 0, iaCount = 0, defectProcesses = 0;
        // Each process checked, by its worst finding: CAP, else Immediate Action, else OK
        const processStatus = { ok: 0, ia: 0, cap: 0 };

        for (const p of processes) {
            const h = p.rqcArea.rqcHeader;
            headers.add(h.rqcHeaderId);
            const defects = p.rqcInspections.filter(i => i.qtyDefect > 0 && matches(i.masterDefect.defect, dims.defect));
            const defect = defects.reduce((s, i) => s + i.qtyDefect, 0);
            const hasDefect = defects.length > 0 ? 1 : 0;
            qtyChecking += p.qtyChecking;
            qtyDefect += defect;
            defectProcesses += hasDefect;
            if (defects.some(i => i.status === 'CAP')) processStatus.cap++;
            else if (hasDefect) processStatus.ia++;
            else processStatus.ok++;
            for (const i of defects) {
                if (i.status === 'CAP') capCount++;
                else if (i.status === 'IMMEDIATE_ACTION') iaCount++;
                r.defect.add(i.masterDefect.defect, i.qtyDefect, 0, 1);
            }
            const d = day(h.date);
            const t = trend.get(d) ?? { date: d, qtyChecking: 0, qtyDefect: 0 };
            t.qtyChecking += p.qtyChecking;
            t.qtyDefect += defect;
            trend.set(d, t);

            r.usp.add(p.setupProcess.masterUsp?.uspName, defect, p.qtyChecking, hasDefect);
            r.ctq.add(p.setupProcess.ctq, defect, p.qtyChecking, hasDefect);
            r.factory.add(h.factory?.factory, defect, p.qtyChecking, hasDefect);
            r.model.add(modelLabel(h.setupModel), defect, p.qtyChecking, hasDefect);
            r.process.add(p.setupProcess.masterProcess.process, defect, p.qtyChecking, hasDefect);
            r.area.add(p.rqcArea.setupArea.masterArea.area, defect, p.qtyChecking, hasDefect);
            r.cell.add(h.cell, defect, p.qtyChecking, hasDefect);
        }
        // A defect's rate is its share of everything checked
        const defectList = r.defect.list().map(x => ({ ...x, qtyChecking }));

        return {
            summary: { inspections: headers.size, processes: processes.length, defectProcesses, qtyChecking, qtyDefect, capCount, iaCount, processStatus },
            trend: [...trend.values()].sort((a, b) => a.date.localeCompare(b.date)),
            top: {
                usp: r.usp.list(), ctq: r.ctq.list(), factory: r.factory.list(), model: r.model.list(),
                process: r.process.list(), area: r.area.list(), cell: r.cell.list(), defect: defectList,
            },
        };
    }

    private async tqc(date: Prisma.DateTimeFilter | undefined, modelId: bigint | undefined, dims: Dims) {
        // TQC has no factory or process: nothing of it can belong to one
        if (dims.factory !== undefined || dims.process !== undefined) return this.emptyTqc();
        const where: Prisma.TqcReportWhereInput = { ...(date && { date }) };
        if (modelId !== undefined) {
            const model = await this.prisma.setupModel.findUnique({ where: { setupModelId: modelId }, select: MODEL_MATCH_SELECT });
            if (!model) return this.emptyTqc();
            Object.assign(where, tqcWhereForModel(model));
        }
        const [fetched, mappings, models, uspOf] = await Promise.all([
            this.prisma.tqcReport.findMany({
                where,
                select: {
                    date: true, time: true, building: true, cell: true, model: true, article: true,
                    qtyDefect: true, qtyChecking: true, defectName: true, uspClassification: true, ctqType: true, moduleType: true,
                },
            }),
            this.prisma.setupDefectTqc.findMany({ select: { defectName: true, ctqType: true } }),
            this.prisma.setupModel.findMany({ select: { modelName: true, modelNo: true } }),
            loadTqcUspLookup(this.prisma, modelId),
        ]);
        if (fetched.length === 0) return this.emptyTqc();

        const ctqByDefect = new Map(mappings.map(m => [norm(m.defectName).toLowerCase(), m.ctqType]));
        // TQC rows belong to a Setup CTQ model by name; a name shared by several Model Nos is shown as the name
        const modelByName = new Map<string, string>();
        for (const m of models) {
            const k = normalizeModelName(m.modelName).toUpperCase();
            modelByName.set(k, modelByName.has(k) ? normalizeModelName(m.modelName) : modelLabel(m));
        }

        type Row = typeof fetched[number];
        const cellOf = (t: Row) => norm(t.cell || t.building).toUpperCase() || 'NO-CELL';
        const moduleOf = (t: Row) => norm(t.moduleType).toUpperCase() || 'UNKNOWN';
        const modelOf = (t: Row) => modelByName.get(normalizeModelName(t.model).toUpperCase()) || norm(t.model) || 'UNKNOWN';
        const ctqOf = (t: Row) => t.ctqType || ctqByDefect.get(norm(t.defectName).toLowerCase());
        // Model, cell and module narrow the rows (and so the checking). Defect, CTQ and USP are about
        // a defect only: every row still marks its hour slot as checked, but only matching defects count.
        const rows = fetched.filter(t => matches(modelOf(t), dims.model) && matches(cellOf(t), dims.cell) && matches(moduleOf(t), dims.area));
        if (rows.length === 0) return this.emptyTqc();
        const defectQty = (t: Row) =>
            isCtqTqcDefect(t) && matches(t.defectName, dims.defect) && matches(ctqOf(t), dims.ctq) && matches(uspOf(t), dims.usp)
                ? Number(t.qtyDefect) || 0 : 0;
        // Checking qty: 960 per day per cell (per module), adjusted by edited hour slots
        const checkingOf = (subset: Row[]) => {
            const days = tqcDayCellChecking(subset, t => `${day(t.date)}_${moduleOf(t)}_${cellOf(t)}`);
            let sum = 0;
            for (const v of days.values()) sum += v;
            return sum;
        };

        const r = { usp: new Ranker(), ctq: new Ranker(), model: new Ranker(), module: new Ranker(), cell: new Ranker(), defect: new Ranker() };
        const byGroup = { model: new Map<string, Row[]>(), module: new Map<string, Row[]>(), cell: new Map<string, Row[]>(), day: new Map<string, Row[]>() };
        const push = (m: Map<string, Row[]>, k: string, t: Row) => { const a = m.get(k); if (a) a.push(t); else m.set(k, [t]); };
        let qtyDefect = 0, defectRows = 0;

        for (const t of rows) {
            const keys = { model: modelOf(t), module: moduleOf(t), cell: cellOf(t), day: day(t.date) };
            push(byGroup.model, keys.model, t);
            push(byGroup.module, keys.module, t);
            push(byGroup.cell, keys.cell, t);
            push(byGroup.day, keys.day, t);
            // Every row marks its hour slot as checked; every defect counts
            const q = defectQty(t);
            r.model.add(keys.model, q, 0, q > 0 ? 1 : 0);
            r.module.add(keys.module, q, 0, q > 0 ? 1 : 0);
            r.cell.add(keys.cell, q, 0, q > 0 ? 1 : 0);
            if (q <= 0) continue;
            qtyDefect += q;
            defectRows++;
            r.usp.add(uspOf(t), q, 0, 1);
            r.ctq.add(ctqOf(t), q, 0, 1);
            r.defect.add(t.defectName, q, 0, 1);
        }

        const qtyChecking = checkingOf(rows);
        for (const [name, subset] of byGroup.model) r.model.setChecking(name, checkingOf(subset));
        for (const [name, subset] of byGroup.module) r.module.setChecking(name, checkingOf(subset));
        for (const [name, subset] of byGroup.cell) r.cell.setChecking(name, checkingOf(subset));
        const trend: Trend[] = [...byGroup.day.entries()].map(([d, subset]) => ({
            date: d,
            qtyChecking: checkingOf(subset),
            qtyDefect: subset.reduce((s, t) => s + defectQty(t), 0),
        })).sort((a, b) => a.date.localeCompare(b.date));
        // USP, CTQ and defect rates are their share of everything checked
        const share = (list: Rank[]) => list.map(x => ({ ...x, qtyChecking }));

        return {
            summary: { records: rows.length, defectRows, qtyChecking, qtyDefect },
            trend,
            top: {
                usp: share(r.usp.list()), ctq: share(r.ctq.list()), model: r.model.list(),
                module: r.module.list(), cell: r.cell.list(), defect: share(r.defect.list()),
            },
        };
    }

    private emptyTqc() {
        return {
            summary: { records: 0, defectRows: 0, qtyChecking: 0, qtyDefect: 0 },
            trend: [] as Trend[],
            top: { usp: [], ctq: [], model: [], module: [], cell: [], defect: [] } as Record<string, Rank[]>,
        };
    }
}
