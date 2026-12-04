import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TqcUspSetupController } from './tqc-usp-setup.controller';
import { TqcUspSetupService } from './tqc-usp-setup.service';

@Module({
    imports: [PrismaModule],
    controllers: [TqcUspSetupController],
    providers: [TqcUspSetupService],
})
export class TqcUspSetupModule { }
