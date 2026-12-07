import { Controller, Get, Query, UseInterceptors } from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { AnalyticsService, DRILL_KEYS, DrillKey } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
    constructor(private readonly analytics: AnalyticsService) { }

    /**
     * RQC + TQC figures and rankings for the Dashboard Analytics page. Besides the period and model,
     * it takes the drill-down values picked on the page: model (a name), cell, area, process, defect,
     * factory, ctq and usp.
     */
    @Get('overview')
    @UseInterceptors(CacheInterceptor)
    async overview(
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
        @Query('modelId') modelId?: string,
        @Query() query: Record<string, unknown> = {},
    ) {
        const drill: Partial<Record<DrillKey, string>> = {};
        for (const k of DRILL_KEYS) {
            const v = query[k];
            if (typeof v === 'string') drill[k] = v;
        }
        return this.analytics.overview({ startDate, endDate, modelId, ...drill });
    }
}
