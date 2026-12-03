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

// "W3" over the month, so every week keeps its label in the narrow sidebar
const WeekTick = ({ x, y, payload }: any) => {
    const [week, month] = formatWeek(payload.value).split(' ');
    return (
        <text x={x} y={y + 9} textAnchor="middle" fontSize={11} fontWeight={600} fill="#4B5563">
            <tspan x={x}>{week}</tspan>
            <tspan x={x} dy={12}>{month}</tspan>
        </text>
    );
};

export function WeeklyDefectRateChart({ data, onWeekClick, onCapClick, activeFilter }: { data?: any[], onWeekClick?: (weekLabel: string) => void, onCapClick?: () => void, activeFilter?: any }) {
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
    // Past this many weeks the bars are too narrow for a value each; the tooltip has them
    const crowded = chartData.length > 8;

    return (
        <div className="bg-white h-full w-full flex flex-col p-2 overflow-hidden relative">
            <h2 className="text-center text-sm font-bold tracking-wide uppercase text-gray-800 mb-2">
                DEFECT RATE BY WEEKLY
            </h2>

            {/* Custom Legend & CAP Button */}
            <div className="flex items-center justify-between ml-12 mb-2 pr-2 relative z-20">
                <div className="flex items-center gap-2 text-[9px] sm:text-[10px] font-semibold text-gray-600 uppercase">
                    <div className="w-3 h-2 bg-[#D9262C]"></div>
                    <span>DEFECT RATE</span>
                </div>
                {hasHighDefect && onCapClick && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onCapClick(); }}
                        className="bg-gold-500 hover:bg-gold-600 text-navy-700 text-[10px] font-bold px-3 py-1 rounded shadow cursor-pointer transition-colors"
                    >
                        CAP Defect Trend
                    </button>
                )}
            </div>

            <div className="flex-1 w-full relative min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        data={chartData}
                        margin={{
                            top: 20,
                            right: 8,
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
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                        <XAxis
                            dataKey="week"
                            axisLine={true}
                            tickLine={false}
                            tick={<WeekTick />}
                            tickFormatter={(week) => formatWeek(week).split(' ')[0]}
                            interval={crowded ? 'preserveStartEnd' : 0}
                            height={34}
                        />
                        <YAxis
                            domain={axis.domain}
                            ticks={axis.ticks}
                            width={36}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: '#6B7280', fontWeight: 500 }}
                            tickFormatter={formatAxisRate}
                        />

                        <ReferenceLine y={WEEKLY_DEFECT_LIMIT} stroke="#D9262C" strokeDasharray="3 3" label={limitTag(`WEEKLY DEFECT LIMIT >${WEEKLY_DEFECT_LIMIT}%`, '#B91C1C')} />

                        <Tooltip
                            cursor={{ fill: 'transparent' }}
                            contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                            labelFormatter={(week) => formatWeek(week)}
                            formatter={(val: any) => [formatRate(val), 'Defect Rate']}
                        />

                        <Bar dataKey="defectRate" fill="#D9262C" maxBarSize={36}>
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-${index}`} fill="#D9262C" fillOpacity={isFaded(entry.week) ? 0.2 : 1} />
                            ))}
                            <LabelList dataKey="defectRate" position="top" formatter={(val: number) => crowded ? '' : formatRate(val)} fill="#D9262C" fontSize={10} fontWeight="bold" />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
