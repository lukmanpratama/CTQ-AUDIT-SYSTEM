'use client';

import React from 'react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    ResponsiveContainer,
    ReferenceLine,
    Tooltip,
    LabelList,
    Cell
} from 'recharts';
import { formatAxisRate, formatRate } from '../../../lib/format-rate';
import { formatWeek } from '../../../lib/format-date';
import { WEEKLY_DEFECT_LIMIT, zeroBasedScale } from '../../../lib/chart-scale';
import { limitTag } from '../../../components/charts/LimitLine';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';
import { CHART_FONT, COLOR, TOOLTIP_STYLE } from '../../../lib/dashboard-theme';

// "W3" over the month, so every week keeps its label in the narrow sidebar
const WeekTick = ({ x, y, payload }: any) => {
    const [week, month] = formatWeek(payload.value).split(' ');
    return (
        <text x={x} y={y + 10} textAnchor="middle" fontSize={CHART_FONT} fill={COLOR.label}>
            <tspan x={x} fontWeight={600}>{week}</tspan>
            <tspan x={x} dy={14}>{month}</tspan>
        </text>
    );
};

export function WeeklyDefectRateChart({ data, loading, onWeekClick, onCapClick, activeFilter }: { data?: any[], loading?: boolean, onWeekClick?: (weekLabel: string) => void, onCapClick?: () => void, activeFilter?: any }) {
    const chartData = data && data.length > 0 ? data : [];

    const isFaded = (weekLabel: string) => {
        if (!activeFilter) return false;
        if (activeFilter.type === 'week') return weekLabel !== activeFilter.label;
        if (activeFilter.type === 'day') {
            const match = weekLabel.match(/^(\w+)\s+(\d{4})\s+W\s+(\d)$/i);
            if (match) {
                const [, mStr, yStr, wStr] = match;
                const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                const monthIndex = monthNames.findIndex(m => m.toLowerCase() === mStr.toLowerCase());
                const year = parseInt(yStr, 10);
                const weekNum = parseInt(wStr, 10);
                const startDay = (weekNum - 1) * 7 + 1;
                const endDay = weekNum === 4 ? new Date(year, monthIndex + 1, 0).getDate() : Math.min(startDay + 6, new Date(year, monthIndex + 1, 0).getDate());
                const startD = new Date(year, monthIndex, startDay).getTime();
                const endD = new Date(year, monthIndex, endDay, 23, 59, 59).getTime(); // exact end of day block
                const dTime = new Date(activeFilter.start).getTime();
                return dTime < startD || dTime > endD;
            }
        }
        return false;
    };

    const hasHighDefect = chartData.some((d: any) => parseFloat(d.defectRate || 0) > WEEKLY_DEFECT_LIMIT);
    // The axis keeps the weekly limit in view, and grows when a week goes past it
    const axis = zeroBasedScale(chartData.map((d: any) => Number(d.defectRate || 0)), { include: 6, intervals: 3 });
    // In the narrow sidebar the values alternate height when the weeks get tight, and past that the tooltip has them
    const staggerValues = chartData.length > 5;
    const crowded = chartData.length > 10;

    return (
        <Panel
            title="Defect Rate by Weekly"
            className="h-full w-full overflow-hidden"
            action={hasHighDefect && onCapClick && (
                <button type="button" onClick={onCapClick} className="admin-btn admin-btn-primary h-7 px-2 text-xs font-semibold">
                    CAP Defect Trend
                </button>
            )}
        >
            {chartData.length === 0 ? <EmptyState>{loading ? 'Memuat data...' : 'Belum ada data mingguan.'}</EmptyState> : (
            <div className="relative min-h-0 w-full flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        data={chartData}
                        margin={{
                            top: 24,
                            right: 4,
                            left: 0,
                            bottom: 0,
                        }}
                        onClick={(e) => {
                            if (e && e.activeLabel && onWeekClick) {
                                onWeekClick(e.activeLabel as string);
                            }
                        }}
                        style={{ cursor: onWeekClick ? 'pointer' : 'default' }}
                    >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLOR.grid} />
                        <XAxis
                            dataKey="week"
                            axisLine={{ stroke: COLOR.axis }}
                            tickLine={false}
                            tick={<WeekTick />}
                            tickFormatter={(week) => formatWeek(week).split(' ')[0]}
                            interval={crowded ? 'preserveStartEnd' : 0}
                            height={38}
                        />
                        <YAxis
                            domain={axis.domain}
                            ticks={axis.ticks}
                            width={40}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                            tickFormatter={formatAxisRate}
                        />

                        <ReferenceLine y={WEEKLY_DEFECT_LIMIT} stroke={COLOR.weeklyLimit} strokeDasharray="5 5" label={limitTag(`WEEKLY LIMIT >${WEEKLY_DEFECT_LIMIT}%`, COLOR.weeklyLimit)} />

                        <Tooltip
                            cursor={{ fill: 'transparent' }}
                            contentStyle={TOOLTIP_STYLE}
                            labelFormatter={(week) => formatWeek(week)}
                            formatter={(val: any) => [formatRate(val), 'Defect Rate']}
                        />

                        <Bar dataKey="defectRate" fill={COLOR.defect} maxBarSize={36}>
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-${index}`} fill={COLOR.defect} fillOpacity={isFaded(entry.week) ? 0.2 : 1} />
                            ))}
                            <LabelList
                                dataKey="defectRate"
                                content={(props: any) => {
                                    const { x, y, width, value, index } = props;
                                    if (crowded || value == null || isNaN(x) || isNaN(y)) return null;
                                    return (
                                        <text x={x + width / 2} y={y - (staggerValues && index % 2 === 1 ? 18 : 5)} textAnchor="middle" fontSize={CHART_FONT} fontWeight="bold" fill={COLOR.defect}>
                                            {formatRate(value)}
                                        </text>
                                    );
                                }}
                            />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            )}
        </Panel>
    );
}
