import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { TqcUspSetupService } from './tqc-usp-setup.service';

/** Setup CTQ TQC: the USP of each TQC defect name, per Setup CTQ model */
@Controller('tqc-usp-setup')
export class TqcUspSetupController {
    constructor(private readonly service: TqcUspSetupService) { }

    @Get('models')
    listModels() {
        return this.service.listModels();
    }

    @Get('models/:modelId')
    getModel(@Param('modelId') modelId: string) {
        return this.service.getModel(modelId);
    }

    @Put('models/:modelId')
    setUsp(@Param('modelId') modelId: string, @Body() body: { defectName?: string; uspId?: string | null; uspName?: string | null }) {
        return this.service.setUsp(modelId, body);
    }
}
