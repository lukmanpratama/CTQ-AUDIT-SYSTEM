'use client';

import React from 'react';
import { CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatAxisRate, formatRate } from '../../lib/format-rate';
import { formatDate } from '../../lib/format-date';
import { passRateScale } from '../../lib/chart-scale';
import { CHART_FONT, COLOR } from '../../lib/dashboard-theme';
import { EmptyState } from '../dashboard/Panel';
import { ScrollableChart } from './ScrollableChart';
import { useFitScreen } from '../LandscapeFit';

function PassRateTooltip({ active, payload, label }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="min-w-[150px] rounded-md border border-gray-200 bg-white p-3 text-xs text-navy-700 shadow-lg">
            <p className="mb-2 border-b pb-2 font-bold">{formatDate(label)}</p>
            <p className="flex justify-between gap-4">
                <span className="font-semibold uppercase">Pass Rate</span>
                <span className="font-bold tabular-nums">{formatRate(payload[0].value)}</span>
            </p>
        </div>
    );
}

/**
 * Daily pass rate of RQC Inline and TQC End of Line: `data` is [{ date, passRate }]. A click anywhere
 * in a day's column picks that day; the picked day turns gold and the others dim.
 * Fills its parent, which needs a height.
 */
export function PassRateTrendChart({ data, selected, onClick, animationDuration, emptyText = 'Belum ada data pass rate.' }: {
    data: any[];
    emptyText?: string;
    selected: string | null;
    onClick: (event: any) => void;
    animationDuration?: number;
}) {
    // On one screen held sideways the chart is short, so only the picked day keeps its value
    const compact = useFitScreen();

    if (data.length === 0) return <EmptyState className="h-full">{emptyText}</EmptyState>;

    const axis = passRateScale(data.map(d => d.passRate));
    const isFaded = (date: string) => !!selected && date !== selected;
    // With many days the values over the line alternate height, and beyond that only the picked one stays
    const staggerValues = !compact && data.length > 15;
    const selectedValueOnly = compact || data.length > 32;

    return (
        <ScrollableChart points={data.length} perPoint={34} startAtEnd>
        <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: staggerValues ? 40 : 28, right: 30, left: 0, bottom: 0 }} onClick={onClick} style={{ cursor: 'pointer' }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLOR.grid} />
                <Tooltip content={<PassRateTooltip />} cursor={{ stroke: COLOR.axis, strokeWidth: 1, strokeDasharray: '5 5' }} />
                <XAxis
                    dataKey="date"
                    height={58}
                    tick={(props: any) => {
                        const { x, y, payload } = props;
                        const picked = selected === payload.value;
                        return (
                            <text
                                x={x} y={y} dx={-5} dy={10}
                                textAnchor="end"
                                transform={`rotate(-35, ${x}, ${y})`}
                                fontSize={CHART_FONT}
                                fill={picked ? COLOR.goldDark : COLOR.label}
                                fillOpacity={isFaded(payload.value) ? 0.3 : 1}
                                fontWeight={picked ? 'bold' : 'normal'}
                            >
                                {formatDate(payload.value)}
                            </text>
                        );
                    }}
                    axisLine={{ stroke: COLOR.axis }}
                    tickLine={{ stroke: COLOR.axis }}
                    interval={Math.floor(data.length / 32)}
                    // Keeps the first and last value labels clear of the axis and the card edge
                    padding={{ left: 24, right: 12 }}
                />
                <YAxis
                    domain={axis.domain}
                    ticks={axis.ticks}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                    tickFormatter={formatAxisRate}
                />
                <Line
                    animationDuration={animationDuration}
                    type="monotone"
                    dataKey="passRate"
                    stroke={COLOR.navy}
                    strokeWidth={2}
                    strokeOpacity={selected ? 0.35 : 1}
                    dot={(props: any) => {
                        const { cx, cy, payload } = props;
                        if (isNaN(cx) || isNaN(cy)) return <g key={`dot-${payload?.date}`} />;
                        const picked = selected === payload.date;
                        return (
                            <g key={`dot-${payload.date}`} style={{ cursor: 'pointer' }}>
                                {/* Larger invisible hit area so the point is easy to click */}
                                <circle cx={cx} cy={cy} r={12} fill="transparent" />
                                <circle
                                    cx={cx}
                                    cy={cy}
                                    r={picked ? 6 : 4}
                                    fill={picked ? COLOR.gold : COLOR.navy}
                                    fillOpacity={isFaded(payload.date) ? 0.2 : 1}
                                    stroke={picked ? COLOR.navy : 'none'}
                                    strokeWidth={picked ? 2 : 0}
                                />
                            </g>
                        );
                    }}
                    activeDot={{ r: 6, fill: COLOR.gold, stroke: COLOR.navy, strokeWidth: 2 }}
                >
                    <LabelList
                        dataKey="passRate"
                        content={(props: any) => {
                            const { x, y, value, index } = props;
                            if (isNaN(x) || isNaN(y) || value == null) return null;
                            const date = data[index]?.date;
                            const picked = !!date && selected === date;
                            if (selectedValueOnly && !picked) return null;
                            return (
                                <text
                                    x={x} y={y - (staggerValues && index % 2 === 1 ? 24 : 10)}
                                    textAnchor="middle"
                                    fontSize={CHART_FONT}
                                    fill={COLOR.navy}
                                    fillOpacity={isFaded(date) ? 0.2 : 1}
                                    fontWeight={picked ? 'bold' : 'normal'}
                                >
                                    {formatRate(value)}
                                </text>
                            );
                        }}
                    />
                </Line>
            </LineChart>
        </ResponsiveContainer>
        </ScrollableChart>
    );
}
