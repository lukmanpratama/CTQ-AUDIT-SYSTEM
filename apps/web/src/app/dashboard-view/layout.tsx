import React from 'react';
import { LandscapeFit } from '../../components/LandscapeFit';

/** Same scale as the model dashboards on a phone or tablet held sideways, so Back doesn't change the size */
export default function DashboardViewLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <LandscapeFit />
            {children}
        </>
    );
}
