'use client';

import React, { useEffect, useRef } from 'react';

/**
 * On phones and tablets a chart with many points keeps `perPoint` pixels for each and scrolls sideways,
 * instead of squeezing its labels into each other. From `lg` up it just fills its parent.
 * Fills its parent, which needs a height.
 */
export function ScrollableChart({ points, perPoint, startAtEnd = false, children }: {
    points: number;
    perPoint: number;
    /** Open on the latest point (charts over time) */
    startAtEnd?: boolean;
    children: React.ReactNode;
}) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (startAtEnd && ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
    }, [points, startAtEnd]);

    return (
        <div ref={ref} className="h-full w-full overflow-x-auto overflow-y-hidden lg:overflow-visible">
            <div className="h-full min-w-[var(--chart-width)] lg:min-w-0" style={{ '--chart-width': `${points * perPoint}px` } as React.CSSProperties}>
                {children}
            </div>
        </div>
    );
}
