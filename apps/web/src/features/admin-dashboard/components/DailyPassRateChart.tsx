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
import { formatDate } from '../../../lib/format-date';
import { DAILY_DEFECT_LIMIT, zeroBasedScale } from '../../../lib/chart-scale';
import { limitTag } from '../../../components/charts/LimitLine';

export function DailyPassRateChart({ data, onDateClick, activeFilter }: { data?: any[], onDateClick?: (date: string) => void, activeFilter?: any }) {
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
                <div className="bg-white/90 backdrop-blur-sm p-3 border border-gray-200 text-xs shadow-lg rounded">
                    <p className="font-bold text-gray-700 mb-2">{formatDate(label)}</p>
                    <p className="text-navy-700 font-medium flex justify-between gap-4">
                        <span>PASS RATE</span> <span>{formatRate(passRate)}</span>
                    </p>
                    <p className="text-[#D9262C] font-medium flex justify-between gap-4">
                        <span>DEFECT RATE TQC</span> <span>{formatRate(defectRate)}</span>
                    </p>
                    <p className="text-gold-500 font-medium flex justify-between gap-4">
                        <span>DEFECT RATE RQC</span> <span>{formatRate(defectRateRqc)}</span>
                    </p>
                    <p className="text-red-400 font-medium flex justify-between gap-4">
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
            <text x={x + width / 2} y={y - 8} fill={color} textAnchor="middle" fontSize={11} fontWeight="bold" fillOpacity={faded ? 0.2 : 1}>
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
        return (
            <text x={x} y={y + dy + dyValue} fill={color} textAnchor="middle" fontSize={11} fontWeight="bold" fillOpacity={faded ? 0.2 : 1}>
                {displayValue}
            </text>
        );
    };

    return (
        <div className="bg-white h-full w-full flex flex-col p-2 overflow-hidden">
            {/* Custom Header Title */}
            <h2 className="text-center text-sm font-bold tracking-wide uppercase text-gray-800 mb-1">
                DAILY PASS RATE CTQ
            </h2>

            {/* Custom Legend */}
            <div className="flex justify-center items-center gap-6 text-[10px] sm:text-xs font-semibold text-gray-600 mb-4 uppercase mt-1">
                <div className="flex items-center gap-2">
                    <div className="w-6 h-0.5 bg-navy-700"></div>
                    <span>PASS RATE</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-4 h-3 bg-[#D9262C]"></div>
                    <span>DEFECT RATE TQC</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-4 h-3 bg-gold-500"></div>
                    <span>DEFECT RATE RQC</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-6 h-px bg-[#D9262C]"></div>
                    <span>AVG DEFECT RATE</span>
                </div>
            </div>

            <div className="flex-1 w-full relative min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                        data={finalData}
                        margin={{
                            top: 25,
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
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />

                        <XAxis
                            dataKey="date"
                            axisLine={true}
                            tickLine={true}
                            tick={{ fontSize: 12, fill: '#4B5563', fontWeight: 600 }}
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
                            tick={{ fontSize: 13, fill: '#6B7280', fontWeight: 500 }}
                            tickFormatter={formatAxisRate}
                            label={{ value: 'PASS RATE', angle: -90, position: 'insideLeft', offset: -5, style: { fontSize: 12, fill: '#9CA3AF', fontWeight: 'bold', textAnchor: 'middle' } }}
                        />

                        {/* Right Axis: Defect Rate */}
                        <YAxis
                            yAxisId="right"
                            orientation="right"
                            domain={defectAxis.domain}
                            ticks={defectAxis.ticks}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 13, fill: '#6B7280', fontWeight: 500 }}
                            tickFormatter={formatAxisRate}
                            label={{ value: 'DEFECT RATE', angle: -90, position: 'insideRight', offset: 0, style: { fontSize: 12, fill: '#9CA3AF', fontWeight: 'bold', textAnchor: 'middle' } }}
                        />

                        {/* Daily limit, tagged on the line */}
                        <ReferenceLine y={DAILY_DEFECT_LIMIT} yAxisId="right" stroke="#D9262C" strokeDasharray="5 5" label={limitTag(`DAILY DEFECT LIMIT >${DAILY_DEFECT_LIMIT}%`, '#B91C1C')} />

                        <Tooltip content={<CustomTooltip />} />

                        {/* Values on the chart exactly like mockup */}
                        <Bar yAxisId="right" dataKey="defectRate" fill="#D9262C" maxBarSize={35} name="DEFECT RATE TQC">
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-tqc-${index}`} fill="#D9262C" fillOpacity={isFaded(entry.date) ? 0.2 : 1} />
                            ))}
                            <LabelList dataKey="defectRate" content={(props: any) => <CustomBarLabel {...props} color="#D9262C" formatter={(v: number) => v > 0 ? formatRate(v) : ''} />} />
                        </Bar>

                        <Bar yAxisId="right" dataKey="defectRateRqc" fill="#F5A623" maxBarSize={35} name="DEFECT RATE RQC">
                            {chartData.map((entry: any, index: number) => (
                                <Cell key={`cell-rqc-${index}`} fill="#F5A623" fillOpacity={isFaded(entry.date) ? 0.2 : 1} />
                            ))}
                            <LabelList dataKey="defectRateRqc" content={(props: any) => <CustomBarLabel {...props} color="#F5A623" formatter={(v: number) => v > 0 ? formatRate(v) : ''} />} />
                        </Bar>

                        <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey="passRate"
                            stroke="#0E2947"
                            strokeWidth={2}
                            dot={(props: any) => {
                                const { cx, cy, payload } = props;
                                const faded = isFaded(payload.date);
                                if (isNaN(cx) || isNaN(cy)) return <></>;
                                return <circle key={`dot-${payload.date}`} cx={cx} cy={cy} r={4} fill="#0E2947" fillOpacity={faded ? 0.2 : 1} stroke="none" />;
                            }}
                            activeDot={{ r: 6 }}
                        >
                            <LabelList dataKey="passRate" content={(props: any) => <CustomLineLabel {...props} color="#0E2947" formatter={formatRate} dyValue={0} />} />
                        </Line>

                        <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="avgDefectRate"
                            stroke="#D9262C"
                            strokeWidth={1.5}
                            dot={(props: any) => {
                                const { cx, cy, payload } = props;
                                const faded = isFaded(payload.date);
                                if (isNaN(cx) || isNaN(cy)) return <></>;
                                return <circle key={`dot-avg-${payload.date}`} cx={cx} cy={cy} r={4} fill="#D9262C" fillOpacity={faded ? 0.2 : 1} stroke="none" />;
                            }}
                            activeDot={{ r: 6 }}
                        />
                        {/* No value labels on the average: it is 100 - the pass rate already written above,
                            and they landed on top of the bar labels. The tooltip still lists it. */}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
