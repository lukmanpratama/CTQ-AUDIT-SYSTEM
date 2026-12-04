import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { modelLabel, normalizeModelName } from '../common/model-match';

/** Defect name as a mapping key: trimmed, single spaces, lower case */
export const tqcDefectKey = (name: unknown) => String(name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const modelKey = (name: unknown) => normalizeModelName(name).toUpperCase();

/**
 * Setup CTQ TQC: per Setup CTQ model, which USP each TQC defect name belongs to. TQC rows reach a
 * model through their Model column (same name as the Setup CTQ model). Stored in setup_tqc_usp,
 * created here with raw SQL like the other late columns, so no Prisma migration is needed.
 */
@Injectable()
export class TqcUspSetupService implements OnModuleInit {
    private readonly logger = new Logger(TqcUspSetupService.name);

    constructor(private readonly prisma: PrismaService) { }

    async onModuleInit() {
        try {
            await this.prisma.$executeRawUnsafe(`
                CREATE TABLE IF NOT EXISTS setup_tqc_usp (
                    setup_tqc_usp_id BIGSERIAL PRIMARY KEY,
                    setup_model_id BIGINT NOT NULL REFERENCES setup_model(setup_model_id) ON DELETE CASCADE,
                    defect_key VARCHAR(200) NOT NULL,
                    defect_name VARCHAR(200) NOT NULL,
                    usp_id BIGINT NOT NULL REFERENCES master_usp(usp_id) ON DELETE CASCADE,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    UNIQUE (setup_model_id, defect_key)
                )`);
            this.logger.log('DB migration: setup_tqc_usp table ensured');
        } catch (e: any) {
            this.logger.warn('setup_tqc_usp check skipped: ' + e.message);
        }
    }

    /** Setup CTQ models with how many TQC rows / defect names they have and how many are mapped */
    async listModels() {
        const models = await this.prisma.setupModel.findMany({
            select: { setupModelId: true, modelName: true, modelNo: true, isActive: true },
            orderBy: { modelName: 'asc' },
        });
        const counts = await this.prisma.$queryRawUnsafe<{ model: string; rows: number; defects: number }[]>(`
            SELECT upper(model) AS model, count(*)::int AS rows,
                   count(DISTINCT lower(btrim(regexp_replace(defect_name, '\\s+', ' ', 'g')))) FILTER (WHERE coalesce(qty_defect, 0) > 0)::int AS defects
            FROM tqc_report WHERE model IS NOT NULL GROUP BY upper(model)`);
        const mapped = await this.prisma.$queryRawUnsafe<{ id: bigint; n: number }[]>(
            `SELECT setup_model_id AS id, count(*)::int AS n FROM setup_tqc_usp GROUP BY setup_model_id`);
        const byName = new Map(counts.map(c => [modelKey(c.model), c]));
        const mappedBy = new Map(mapped.map(m => [String(m.id), m.n]));
        return models.map(m => {
            const c = byName.get(modelKey(m.modelName));
            return {
                setupModelId: String(m.setupModelId),
                modelName: m.modelName,
                modelNo: m.modelNo,
                label: modelLabel(m),
                isActive: m.isActive,
                tqcRows: c?.rows ?? 0,
                defectNames: c?.defects ?? 0,
                mapped: mappedBy.get(String(m.setupModelId)) ?? 0,
            };
        });
    }

    /** The model's TQC defect names (with totals), its USPs and the USP chosen per defect */
    async getModel(modelId: string) {
        const id = this.parseId(modelId);
        const model = await this.prisma.setupModel.findUnique({
            where: { setupModelId: id },
            select: { setupModelId: true, modelName: true, modelNo: true, masterUsps: { select: { uspId: true, uspName: true }, orderBy: { uspName: 'asc' } } },
        });
        if (!model) throw new NotFoundException('Model not found');

        const defects = await this.prisma.$queryRawUnsafe<{ key: string; name: string; rows: number; qty: number }[]>(`
            SELECT lower(btrim(regexp_replace(defect_name, '\\s+', ' ', 'g'))) AS key,
                   min(btrim(regexp_replace(defect_name, '\\s+', ' ', 'g'))) AS name,
                   count(*)::int AS rows, coalesce(sum(qty_defect), 0)::float AS qty
            FROM tqc_report
            WHERE upper(model) = upper($1) AND coalesce(btrim(defect_name), '') <> '' AND coalesce(qty_defect, 0) > 0
            GROUP BY 1 ORDER BY qty DESC`, normalizeModelName(model.modelName));
        const maps = await this.prisma.$queryRawUnsafe<{ key: string; name: string; usp_id: bigint }[]>(
            `SELECT defect_key AS key, defect_name AS name, usp_id FROM setup_tqc_usp WHERE setup_model_id = $1`, id);
        const ctq = await this.prisma.setupDefectTqc.findMany({ select: { defectName: true, ctqType: true } });
        const ctqByKey = new Map(ctq.map(c => [tqcDefectKey(c.defectName), c.ctqType]));
        const uspByKey = new Map(maps.map(m => [m.key, String(m.usp_id)]));

        const rows = defects.map(d => ({
            defectName: d.name,
            rows: d.rows,
            qtyDefect: d.qty,
            ctqType: ctqByKey.get(d.key) ?? null,
            uspId: uspByKey.get(d.key) ?? null,
        }));
        // Mappings of defect names no longer in the TQC data stay listed, so they can be cleared
        const seen = new Set(defects.map(d => d.key));
        for (const m of maps) {
            if (!seen.has(m.key)) rows.push({ defectName: m.name, rows: 0, qtyDefect: 0, ctqType: ctqByKey.get(m.key) ?? null, uspId: String(m.usp_id) });
        }
        return {
            setupModelId: String(model.setupModelId),
            label: modelLabel(model),
            usps: model.masterUsps.map(u => ({ uspId: String(u.uspId), uspName: u.uspName })),
            defects: rows,
        };
    }

    /**
     * Sets the USP of one TQC defect name for a model: an existing USP (uspId), a new one typed by
     * name (uspName, added to the model's USPs) or none (both empty).
     */
    async setUsp(modelId: string, body: { defectName?: string; uspId?: string | null; uspName?: string | null }) {
        const id = this.parseId(modelId);
        const defectName = String(body?.defectName ?? '').replace(/\s+/g, ' ').trim();
        if (!defectName) throw new BadRequestException('defectName is required.');
        if (defectName.length > 200) throw new BadRequestException('defectName is too long (max 200).');
        const key = tqcDefectKey(defectName);

        let uspId: bigint | null = null;
        if (body?.uspId) {
            if (!/^\d+$/.test(String(body.uspId))) throw new BadRequestException('uspId must be a number.');
            const usp = await this.prisma.masterUsp.findUnique({ where: { uspId: BigInt(body.uspId) }, select: { uspId: true, setupModelId: true } });
            if (!usp || usp.setupModelId !== id) throw new BadRequestException('The USP does not belong to this model.');
            uspId = usp.uspId;
        } else if (body?.uspName && String(body.uspName).trim()) {
            const uspName = String(body.uspName).replace(/\s+/g, ' ').trim();
            if (uspName.length > 150) throw new BadRequestException('USP name is too long (max 150).');
            const existing = await this.prisma.masterUsp.findFirst({
                where: { setupModelId: id, uspName: { equals: uspName, mode: 'insensitive' } },
                select: { uspId: true },
            });
            uspId = existing?.uspId ?? (await this.prisma.masterUsp.create({
                data: { setupModelId: id, uspName, uspCode: `USP-${Date.now().toString(36).toUpperCase()}`, isActive: true },
                select: { uspId: true },
            })).uspId;
        }

        if (uspId === null) {
            await this.prisma.$executeRawUnsafe(`DELETE FROM setup_tqc_usp WHERE setup_model_id = $1 AND defect_key = $2`, id, key);
        } else {
            await this.prisma.$executeRawUnsafe(`
                INSERT INTO setup_tqc_usp (setup_model_id, defect_key, defect_name, usp_id) VALUES ($1, $2, $3, $4)
                ON CONFLICT (setup_model_id, defect_key) DO UPDATE SET defect_name = EXCLUDED.defect_name, usp_id = EXCLUDED.usp_id, updated_at = now()`,
                id, key, defectName, uspId);
        }
        return { defectName, uspId: uspId === null ? null : String(uspId) };
    }

    private parseId(modelId: string) {
        if (!/^\d+$/.test(String(modelId))) throw new BadRequestException('modelId must be a number.');
        return BigInt(modelId);
    }
}

/**
 * USP of TQC rows, from Setup CTQ TQC: `uspOf(row)` gives the row's own USP Classification when
 * filled, else the USP set for its model and defect name, else null. Pass a model to look only at
 * that model's mappings; without one, a row's model is found by its Model column.
 */
export async function loadTqcUspLookup(prisma: PrismaService, setupModelId?: bigint) {
    const rows = await prisma.$queryRawUnsafe<{ model_name: string; key: string; usp_name: string }[]>(`
        SELECT m.model_name, s.defect_key AS key, u.usp_name
        FROM setup_tqc_usp s JOIN setup_model m ON m.setup_model_id = s.setup_model_id JOIN master_usp u ON u.usp_id = s.usp_id
        ${setupModelId !== undefined ? 'WHERE s.setup_model_id = $1' : ''}`,
        ...(setupModelId !== undefined ? [setupModelId] : [])).catch(() => []);
    const map = new Map<string, string>();
    for (const r of rows) {
        const k = setupModelId !== undefined ? r.key : `${modelKey(r.model_name)}|${r.key}`;
        if (!map.has(k)) map.set(k, r.usp_name);
    }
    return (row: { model?: string | null; defectName?: string | null; uspClassification?: string | null }): string | null => {
        const own = row.uspClassification?.trim();
        if (own) return own;
        const key = tqcDefectKey(row.defectName);
        return map.get(setupModelId !== undefined ? key : `${modelKey(row.model)}|${key}`) ?? null;
    };
}
