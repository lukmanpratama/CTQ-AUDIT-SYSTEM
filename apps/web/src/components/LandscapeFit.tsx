'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

/** Width the dashboards are laid out at on a phone or small tablet held sideways; the browser scales it to the screen. */
const DESIGN_WIDTH = 1280;
/** Touch screens up to this long side (an iPad Pro is 1366) count as phones and tablets. */
const MAX_TOUCH_SCREEN = 1400;
/** The viewport Next.js renders for every page */
const DEFAULT_VIEWPORT = 'width=device-width, initial-scale=1';

/**
 * Dashboards on a phone or tablet held sideways: the whole dashboard on one screen, no scrolling.
 * Sets `fit-screen` on <html>, which the `fit:` Tailwind variant uses to make each page exactly one screen
 * high, and on screens narrower than DESIGN_WIDTH lays the page out at that width (viewport meta), so the
 * desktop layout shows with everything scaled down. Held upright, the page keeps its phone layout.
 */
export function LandscapeFit() {
    useLayoutEffect(() => {
        const root = document.documentElement;
        const landscape = window.matchMedia('(orientation: landscape)');
        const touch = window.matchMedia('(pointer: coarse)');
        // Next.js puts a new viewport tag in on every navigation between the dashboards, so it is looked up
        // each time (a kept reference would point at a removed tag, leaving the page phone-wide but cut to one screen)
        const viewportTag = () => document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
        const firstContent = viewportTag()?.getAttribute('content');
        const original = firstContent && !firstContent.startsWith(`width=${DESIGN_WIDTH}`) ? firstContent : DEFAULT_VIEWPORT;

        // Held sideways, from the device itself: right from the first turn event, while the page and the media
        // query still show the old shape (reading them then flipped the page back to the wrong mode)
        const isSideways = () => {
            const type = window.screen.orientation?.type;
            if (type) return type.startsWith('landscape');
            const angle = (window as any).orientation; // older iPhones and iPads
            if (typeof angle === 'number') return Math.abs(angle) === 90;
            return landscape.matches;
        };

        const apply = () => {
            const meta = viewportTag();
            // screen.width stays the upright width on iPhones and iPads, so take the longer side
            const longSide = Math.max(window.screen.width, window.screen.height);
            const fit = touch.matches && isSideways() && longSide <= MAX_TOUCH_SCREEN;
            root.classList.toggle('fit-screen', fit);
            if (!meta) return;
            // The scale is given too: a browser that had initial-scale=1 keeps it and would show only the left part.
            // While the tag is still the phone one and the page has already turned, innerWidth is the real width
            // of the screen held sideways; right after the turn it is still the upright one, so the long side is used.
            const scaled = fit && longSide < DESIGN_WIDTH;
            const current = meta.getAttribute('content');
            const turned = window.innerWidth > window.innerHeight;
            const deviceWidth = current === original && turned && window.innerWidth < DESIGN_WIDTH ? window.innerWidth : longSide;
            const content = scaled ? `width=${DESIGN_WIDTH}, initial-scale=${(deviceWidth / DESIGN_WIDTH).toFixed(4)}` : original;
            if (!scaled && current === original) return;
            if (scaled && current?.startsWith(`width=${DESIGN_WIDTH},`)) return;
            meta.setAttribute('content', content);
        };

        apply();
        landscape.addEventListener('change', apply);
        touch.addEventListener('change', apply);
        // Also the device's own turn events, for browsers that are slow to report the media query
        window.screen.orientation?.addEventListener('change', apply);
        window.addEventListener('orientationchange', apply);
        // A replaced or rewritten viewport tag gets the setting again
        const headWatch = new MutationObserver(apply);
        headWatch.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
        return () => {
            headWatch.disconnect();
            landscape.removeEventListener('change', apply);
            touch.removeEventListener('change', apply);
            window.screen.orientation?.removeEventListener('change', apply);
            window.removeEventListener('orientationchange', apply);
            root.classList.remove('fit-screen');
            viewportTag()?.setAttribute('content', original);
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
