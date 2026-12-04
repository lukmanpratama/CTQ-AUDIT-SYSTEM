// Several Setup CTQ models can share one name (one per Model No), so lists show the Model No too.

type ModelLike = { modelName?: string | null; modelNo?: string | null; articles?: { article: string }[] | null };

export const modelLabel = (model?: ModelLike | null) => {
    if (!model?.modelName) return '';
    return model.modelNo ? `${model.modelName} (${model.modelNo})` : model.modelName;
};

const normName = (s?: string | null) => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase();

/** A TQC row belongs to a model when its Model column is the model's name (case and spacing ignored). */
export const tqcRowMatchesModel = (row: { model?: string | null; article?: string | null }, model: ModelLike) =>
    !!model.modelName && normName(row.model) === normName(model.modelName);
