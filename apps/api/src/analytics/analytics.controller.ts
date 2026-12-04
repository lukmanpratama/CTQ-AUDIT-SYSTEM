import { Controller, Get, Query, UseInterceptors } from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
    constructor(private readonly analytics: AnalyticsService) { }

    /** RQC + TQC figures and rankings for the Dashboard Analytics page */
    @Get('overview')
    @UseInterceptors(CacheInterceptor)
    async overview(
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
        @Query('modelId') modelId?: string,
    ) {
        return this.analytics.overview({ startDate, endDate, modelId });
    }
}
