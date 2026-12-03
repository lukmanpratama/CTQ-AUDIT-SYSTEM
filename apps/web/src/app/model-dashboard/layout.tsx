import React from 'react';
import { LandscapeFit } from '../../components/LandscapeFit';

/** Every dashboard of a model fits one screen on a phone or tablet held sideways */
export default function ModelDashboardLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <LandscapeFit />
            {children}
        </>
    );
}
