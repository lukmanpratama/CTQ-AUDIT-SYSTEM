// Axis scales and defect limits shared by the dashboard charts.

export const WEEKLY_DEFECT_LIMIT = 5;
export const DAILY_DEFECT_LIMIT = 20;

export interface AxisScale {
    domain: [number, number];
    ticks: number[];
}

const finite = (values: number[]) => values.filter(v => Number.isFinite(v));
const tidy = (v: number) => Number(v.toFixed(6));

/** Smallest "round" step (1, 2, 2.5, 5 x 10^n) that is not below `raw`. */
function niceStep(raw: number, integer: boolean): number {
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
    const factors = integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
    const step = (factors.find(f => raw / magnitude <= f + 1e-9) ?? 10) * magnitude;
    return integer ? Math.max(1, Math.ceil(step)) : tidy(step);
}

/**
 * Value axis starting at 0 with evenly spaced ticks, its top just above the largest value.
 * `include` forces the axis to reach at least that value (a limit line that must stay visible).
 */
export function zeroBasedScale(
    values: number[],
    { intervals = 4, include = 0, integer = false }: { intervals?: number; include?: number; integer?: boolean } = {},
): AxisScale {
    const target = Math.max(Math.max(0, ...finite(values)) * 1.15, include) || (integer ? intervals : 1);
    const step = niceStep(target / intervals, integer);
    const count = Math.ceil(target / step - 1e-9);
    const ticks = Array.from({ length: count + 1 }, (_, i) => tidy(i * step));
    return { domain: [0, ticks[count]], ticks };
}

/**
 * Axis for bars compared against limits: it follows the data, so small rates stay readable, and only
 * stretches to a limit the data is getting close to (half of it or more).
 */
export function scaleWithLimits(values: number[], limits: number[]): AxisScale {
    const max = Math.max(0, ...finite(values));
    return zeroBasedScale(values, { include: Math.max(0, ...limits.filter(limit => max >= limit / 2)) });
}

/**
 * Pass rate axis: ends at 100% (a pass rate can't go higher) and starts just under the lowest value,
 * so changes between days are visible.
 */
export function passRateScale(values: number[]): AxisScale {
    const gap = (100 - Math.min(100, ...finite(values))) * 1.25;
    const step = [0.25, 0.5, 1, 2.5, 5, 10, 25].find(s => s * 4 >= gap) ?? 25;
    const ticks = [4, 3, 2, 1, 0].map(i => 100 - i * step);
    return { domain: [ticks[0], 100], ticks };
}
