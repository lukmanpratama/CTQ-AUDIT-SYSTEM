import { Body, Controller, Get, Headers, HttpCode, Post } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { MonitoringService } from './monitoring.service';
import { PresenceService } from './presence.service';

export class HeartbeatDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(30)
    nik!: string;

    /** Path of the page the user has open */
    @IsString()
    @IsOptional()
    @MaxLength(300)
    page?: string;
}

@Controller('monitoring')
export class MonitoringController {
    constructor(
        private readonly monitoring: MonitoringService,
        private readonly presence: PresenceService,
    ) { }

    /** Sent by every open app page about once a minute while it is visible ("who is using the app") */
    @Post('heartbeat')
    @HttpCode(204)
    async heartbeat(@Body() dto: HeartbeatDto, @Headers('user-agent') userAgent?: string) {
        await this.presence.touch(dto.nik.trim(), dto.page ?? '', userAgent);
    }

    /** Everything the Dashboard Monitoring page shows */
    @Get('overview')
    overview() {
        return this.monitoring.overview();
    }
}
