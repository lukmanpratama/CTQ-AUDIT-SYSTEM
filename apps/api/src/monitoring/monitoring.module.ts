import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { PresenceService } from './presence.service';

@Module({
    imports: [PrismaModule],
    controllers: [MonitoringController],
    providers: [MonitoringService, PresenceService],
})
export class MonitoringModule { }
