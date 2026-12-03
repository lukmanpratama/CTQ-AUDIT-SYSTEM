'use client';

import React from 'react';

/**
 * Tag for a recharts <ReferenceLine label={limitTag(...)}>. The chart places it at the line itself,
 * so it can't drift away from the value it names.
 *
 * Horizontal line: the tag sits on the line at its right end.
 * Vertical line: the tag sits above the plot (give the chart a top margin), left of the line
 * (`anchor="end"`) or right of it, `raise` px higher when a second tag is below.
 */
export function limitTag(text: string, color: string, { anchor = 'end', raise = 0 }: { anchor?: 'start' | 'end'; raise?: number } = {}) {
    return function LimitTag({ viewBox }: any) {
        if (!viewBox) return null;
        const { x, y, width = 0 } = viewBox;
        const tagWidth = Math.ceil(text.length * 5.8) + 10;
        const horizontal = width > 0;
        const left = horizontal ? x + width - tagWidth : anchor === 'end' ? x - tagWidth : x;
        const top = horizontal ? y - 15 : y - 15 - raise;
        return (
            <g pointerEvents="none">
                <rect x={left} y={top} width={tagWidth} height={14} rx={2} fill="#FFFFFF" stroke={color} />
                <text x={left + tagWidth / 2} y={top + 10} textAnchor="middle" fontSize={9} fontWeight={700} fill={color}>
                    {text}
                </text>
            </g>
        );
    };
}

/** Names the limits that are beyond the end of the axis, so they don't silently disappear. */
export function OffScaleLimits({ limits, axisMax, className = '' }: { limits: { name: string; value: number }[]; axisMax: number; className?: string }) {
    const hidden = limits.filter(limit => limit.value > axisMax);
    if (hidden.length === 0) return null;
    return (
        <p className={`text-center text-xs text-gray-500 ${className}`}>
            Di luar skala grafik: {hidden.map(limit => `${limit.name} >${limit.value}%`).join(' · ')}
        </p>
    );
}
