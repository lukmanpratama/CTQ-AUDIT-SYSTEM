// The dashboard palette and chart settings, for the places that can't take a Tailwind class
// (recharts props, SVG). The values are the ones in tailwind.config.js. One meaning per colour.

export const COLOR = {
    navy: '#0E2947',        // structure, and the pass rate trend
    navySoft: '#34608F',    // a second pass rate figure
    gold: '#F5A623',        // RQC, and the current selection
    goldDark: '#B47109',    // gold that has to be read as text on white
    defect: '#DC2626',      // defects and TQC (tailwind `danger`), and the daily limit
    pass: '#16A34A',        // passing status (tailwind `success`)
    weeklyLimit: '#B45309', // weekly limit line: the earlier warning
    grid: '#E5E7EB',        // grid lines, and the empty part of a donut
    axis: '#D1D5DB',
    label: '#4B5563',       // axis ticks and value labels
} as const;

/** Smallest text in a dashboard chart. */
export const CHART_FONT = 12;

export const TOOLTIP_STYLE = { fontSize: CHART_FONT, borderRadius: 6, border: `1px solid ${COLOR.grid}` };
