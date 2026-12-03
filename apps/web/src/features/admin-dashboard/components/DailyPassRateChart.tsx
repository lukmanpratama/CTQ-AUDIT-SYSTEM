'use client';

import React from 'react';
import {
    ComposedChart,
    Line,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
    ReferenceLine,
    LabelList,
    Cell
} from 'recharts';
import { formatAxisRate, formatRate } from '../../../lib/format-rate';
import { formatDate, formatWeek } from '../../../lib/format-date';
import { DAILY_DEFECT_LIMIT, zeroBasedScale } from '../../../lib/chart-scale';
import { limitTag } from '../../../components/charts/LimitLine';
import { ScrollableChart } from '../../../components/charts/ScrollableChart';
import { EmptyState, Panel } from '../../../components/dashboard/Panel';
import { FilterChip } from '../../../components/dashboard/Filters';
import { CHART_FONT, COLOR } from '../../../lib/dashboard-theme';

export function DailyPassRateChart({ data, loading, onDateClick, activeFilter, onClearFilter }: { data?: any[], loading?: boolean, onDateClick?: (date: string) => void, activeFilter?: any, onClearFilter: () => void }) {
    const chartData = data && data.length > 0 ? data : [];

    const isFaded = (entryDate: string) => {
        if (!activeFilter) return false;
        if (activeFilter.type === 'day') return entryDate !== activeFilter.label;
        if (activeFilter.type === 'week') {
            const d = new Date(entryDate).getTime();
            // Local time, like the days themselves: a bare date would be read as UTC and fade the first day of the week
            const s = new Date(activeFilter.start + 'T00:00:00').getTime();
            const e = new Date(activeFilter.end + 'T23:59:59').getTime();
            return d < s || d > e;
        }
        return false;
    };

    const finalData = chartData;
    // With many days the pass rate values alternate height so they don't run into each other
    const staggerValues = chartData.length > 15;
    // Beyond that they cannot fit at all: only the picked day (or week) keeps its value, the rest are in the tooltip
    const pickedValuesOnly = chartData.length > 32;

    // Right axis keeps the daily limit in view, and grows when a day goes past it
    const defectAxis = zeroBasedScale(
        chartData.flatMap((d: any) => [d.defectRate, d.defectRateRqc, d.avgDefectRate]),
        { include: DAILY_DEFECT_LIMIT * 1.5, intervals: 3 },
    );

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            const passRate = payload.find((p: any) => p.dataKey === 'passRate')?.value ?? 0;
            const defectRate = payload.find((p: any) => p.dataKey === 'defectRate')?.value ?? 0;
            const defectRateRqc = payload.find((p: any) => p.dataKey === 'defectRateRqc')?.value ?? 0;

            return (
                <div className="rounded-md border border-gray-200 bg-white p-3 text-xs shadow-lg">
                    <p className="font-bold text-gray-700 mb-2">{formatDate(label)}</p>
                    <p className="text-navy-700 font-medium flex justify-between gap-4">
                        <span>PASS RATE</span> <span>{formatRate(passRate)}</span>
                    </p>
                    <p className="text-danger font-medium flex justify-between gap-4">
                        <span>DEFECT RATE TQC</span> <span>{formatRate(defectRate)}</span>
                    </p>
                    <p className="text-gold-700 font-medium flex justify-between gap-4">
                        <span>DEFECT RATE RQC</span> <span>{formatRate(defectRateRqc)}</span>
                    </p>
                    <p className="text-danger font-medium flex justify-between gap-4">
                        <span>AVG DEFECT RATE</span> <span>{formatRate(payload.find((p: any) => p.dataKey === 'avgDefectRate')?.value ?? 0)}</span>
                    </p>
                </div>
            );
        }
        return null;
    };

    const CustomBarLabel = (props: any) => {
        const { x, y, width, value, index, color, formatter } = props;
        if (isNaN(x) || isNaN(y)) return null;
        const displayValue = formatter ? formatter(value) : value;
        if (!displayValue) return null;
        const dataItem = finalData[index];
        const faded = dataItem ? isFaded(dataItem.date) : false;
        return (
            <text x={x + width / 2} y={y - 8} fill={color} textAnchor="middle" fontSize={CHART_FONT} fontWeight="bold" fillOpacity={faded ? 0.2 : 1}>
                {displayValue}
            </text>
        );
    };

    const CustomLineLabel = (props: any) => {
        const { x, y, value, index, color, formatter, dy = -10, dyValue = 0 } = props;
        if (isNaN(x) || isNaN(y)) return null;
        const displayValue = formatter ? formatter(value) : value;
        if (!displayValue) return null;
        const dataItem = finalData[index];
        const faded = dataItem ? isFaded(dataItem.date) : false;
        if (pickedValuesOnly && (!activeFilter || faded)) return null;
        return (
            <text x={x} y={y + dy + dyValue} fill={color} textAnchor="middle" fontSize={CHART_FONT} fontWeight="bold" fillOpacity={faded ? 0.2 : 1}>
                {displayValue}
            </text>
        );
    };

    return (
        <Panel
            title="Daily Pass Rate CTQ"
            className="h-full w-full overflow-hidden"
            action={activeFilter && (
                <FilterChip onClear={onClearFilter}>
                    {activeFilter.type === 'week' ? formatWeek(activeFilter.label) : formatDate(activeFilter.label)}
                </FilterChip>
            )}
        >
            <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs font-semibold uppercase text-gray-600">
                <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-navy-700" />Pass Rate</span>
                <span className="flex items-center gap-2"><span className="h-3 w-4 bg-danger" />Defect Rate TQC</span>
                <span className="flex items-center gap-2"><span className="h-3 w-4 bg-gold-500" />Defect Rate RQC</span>
                <span className="flex items-center gap-2"><span className="h-px w-6 bg-danger" />Avg Defect Rate</span>
            </div>

            {chartData.length === 0 ? <EmptyState>{loading ? 'Memuat data...' : 'Belum ada data pass rate.'}</EmptyState> : (
            <div className="flex-1 w-full relative min-h-0">
                <ScrollableChart points={finalData.length} perPoint={22} startAtEnd>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                        data={finalData}
                        margin={{
                            top: staggerValues ? 38 : 25,
                            right: 40,
                            left: 10,
                            bottom: 10,
                        }}
                        onClick={(e) => {
                            if (e && e.activeLabel && onDateClick) {
                                onDateClick(e.activeLabel as string);
                            }
                        }}
                        style={{ cursor: onDateClick ? 'pointer' : 'default' }}
                    >
                        {/* Horizontal lines only, very light */}
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLOR.grid} />

                        <XAxis
                            dataKey="date"
                            axisLine={true}
                            tickLine={true}
                            tick={{ fontSize: CHART_FONT, fill: COLOR.label, fontWeight: 600 }}
                            tickFormatter={formatDate}
                            dy={10}
                        />

                        {/* Left Axis: Pass Rate (0-100) */}
                        <YAxis
                            yAxisId="left"
                            domain={[0, 100]}
                            ticks={[0, 50, 100]}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                            tickFormatter={formatAxisRate}
                            label={{ value: 'PASS RATE', angle: -90, position: 'insideLeft', offset: -5, style: { fontSize: CHART_FONT, fill: COLOR.label, fontWeight: 'bold', textAnchor: 'middle' } }}
                        />

                        {/* Right Axis: Defect Rate */}
                        <YAxis
                            yAxisId="right"
                            orientation="right"
                            domain={defectAxis.domain}
                            ticks={defectAxis.ticks}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: CHART_FONT, fill: COLOR.label }}
                            tickFormatter={formatAxisRate}
                            label={{ value: 'DEFECT RATE', angle: -90, position: 'insideRight', offset: 0, style: { fontSize: CHART_FONT, fill: COLOR.label, fontWeight: 'bold', textAnchor: 'middle' } }}
                        />

                        {/* Daily limit, tagged on the line */}
                        <ReferenceLine y={DAILY_DEFECT_LIMIT} yAxisId="right" stroke={COLOR.defect} strokeDasharray="5 5" label={limitTag(`DAILY DEFECT LIMIT >${DAILY_DEFECT_LIMIT}%`, COLOR.defect)} />

                        <Tooltip content={<CustomTooltip />} />

                        {/* Values on the chart exactly like mockup */}
                        <Bar yAxisId="right" dataKey="defectRate" fill={COLOR.defect} maxBarSize={35} name="DEFECT RATE TQC">
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-tqc-${index}`} fill={COLOR.defect} fillOpacity={isFaded(entry.date) ? 0.2 : 1} />
                            ))}
                            <LabelList dataKey="defectRate" content={(props: any) => <CustomBarLabel {...props} color={COLOR.defect} formatter={(v: number) => v > 0 ? formatRate(v) : ''} />} />
                        </Bar>

                        <Bar yAxisId="right" dataKey="defectRateRqc" fill={COLOR.gold} maxBarSize={35} name="DEFECT RATE RQC">
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-rqc-${index}`} fill={COLOR.gold} fillOpacity={isFaded(entry.date) ? 0.2 : 1} />
                            ))}
                            <LabelList dataKey="defectRateRqc" content={(props: any) => <CustomBarLabel {...props} color={COLOR.goldDark} formatter={(v: number) => v > 0 ? formatRate(v) : ''} />} />
                        </Bar>

                        <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey="passRate"
                            stroke={COLOR.navy}
                            strokeWidth={2}
                            dot={(props: any) => {
                                const { cx, cy, payload } = props;
                                const faded = isFaded(payload.date);
                                if (isNaN(cx) || isNaN(cy)) return <></>;
                                return <circle key={`dot-${payload.date}`} cx={cx} cy={cy} r={4} fill={COLOR.navy} fillOpacity={faded ? 0.2 : 1} stroke="none" />;
                            }}
                            activeDot={{ r: 6 }}
                        >
                            <LabelList dataKey="passRate" content={(props: any) => <CustomLineLabel {...props} color={COLOR.navy} formatter={formatRate} dyValue={staggerValues && props.index % 2 === 1 ? -14 : 0} />} />
                        </Line>

                        <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="avgDefectRate"
                            stroke={COLOR.defect}
                            strokeWidth={1.5}
                            dot={(props: any) => {
                                const { cx, cy, payload } = props;
                                const faded = isFaded(payload.date);
                                if (isNaN(cx) || isNaN(cy)) return <></>;
                                return <circle key={`dot-avg-${payload.date}`} cx={cx} cy={cy} r={4} fill={COLOR.defect} fillOpacity={faded ? 0.2 : 1} stroke="none" />;
                            }}
                            activeDot={{ r: 6 }}
                        />
                        {/* No value labels on the average: it is 100 - the pass rate already written above,
                            and they landed on top of the bar labels. The tooltip still lists it. */}
                    </ComposedChart>
                </ResponsiveContainer>
                </ScrollableChart>
            </div>
            )}
        </Panel>
    );
}
