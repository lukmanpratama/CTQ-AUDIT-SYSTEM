'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

/** Width the dashboards are laid out at on a phone or small tablet held sideways; the browser scales it to the screen. */
const DESIGN_WIDTH = 1280;
/** Touch screens up to this long side (an iPad Pro is 1366) count as phones and tablets. */
const MAX_TOUCH_SCREEN = 1400;

/**
 * Dashboards on a phone or tablet held sideways: the whole dashboard on one screen, no scrolling.
 * Sets `fit-screen` on <html>, which the `fit:` Tailwind variant uses to make each page exactly one screen
 * high, and on screens narrower than DESIGN_WIDTH lays the page out at that width (viewport meta), so the
 * desktop layout shows with everything scaled down. Held upright, the page keeps its phone layout.
 */
export function LandscapeFit() {
    useLayoutEffect(() => {
        const root = document.documentElement;
        const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
        const original = meta?.getAttribute('content') ?? 'width=device-width, initial-scale=1';
        const landscape = window.matchMedia('(orientation: landscape)');
        const touch = window.matchMedia('(pointer: coarse)');

        const apply = () => {
            // screen.width stays the upright width on iPhones and iPads, so take the longer side
            const longSide = Math.max(window.screen.width, window.screen.height);
            const fit = touch.matches && landscape.matches && longSide <= MAX_TOUCH_SCREEN;
            root.classList.toggle('fit-screen', fit);
            // The scale is given too: a browser that had initial-scale=1 keeps it and would show only the left part.
            // innerWidth is still the real width here, as the page only scales once it is sideways.
            const scaled = fit && longSide < DESIGN_WIDTH;
            const deviceWidth = meta?.getAttribute('content') === original ? window.innerWidth : longSide;
            const content = scaled ? `width=${DESIGN_WIDTH}, initial-scale=${(deviceWidth / DESIGN_WIDTH).toFixed(4)}` : original;
            if (meta && meta.getAttribute('content') !== content) meta.setAttribute('content', content);
        };

        apply();
        landscape.addEventListener('change', apply);
        touch.addEventListener('change', apply);
        return () => {
            landscape.removeEventListener('change', apply);
            touch.removeEventListener('change', apply);
            root.classList.remove('fit-screen');
            if (meta) meta.setAttribute('content', original);
        };
    }, []);

    return null;
}

/** True while LandscapeFit has the page on one screen, for charts that leave out detail when short */
export function useFitScreen() {
    const [fit, setFit] = useState(false);
    useEffect(() => {
        const root = document.documentElement;
        const read = () => setFit(root.classList.contains('fit-screen'));
        read();
        const observer = new MutationObserver(read);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);
    return fit;
}
