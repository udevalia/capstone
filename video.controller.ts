import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { config } from './config.js';

type Uploaded = { buffer: Buffer; originalname: string; mimetype: string; size: number };

@ApiTags('Video comparison')
@Controller('videos')
export class VideoController {
  @Post('compare')
  @ApiOperation({ summary: 'Compare two videos using uniform frame sampling' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'sampleCount', required: false, type: Number, example: 8 })
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'reference', maxCount: 1 },
    { name: 'candidate', maxCount: 1 },
  ], {
    storage: memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 2 },
  }))
  async compare(
    @UploadedFiles() files: { reference?: Uploaded[]; candidate?: Uploaded[] },
    @Query('sampleCount') sampleCount = '8',
  ) {
    const reference = files.reference?.[0];
    const candidate = files.candidate?.[0];
    if (!reference || !candidate) {
      throw new BadRequestException('Both reference and candidate videos are required');
    }

    const count = Number(sampleCount);
    if (!Number.isInteger(count) || count < 2 || count > 30) {
      throw new BadRequestException('sampleCount must be an integer between 2 and 30');
    }

    const form = new FormData();
    form.append('reference', new Blob([new Uint8Array(reference.buffer)], { type: reference.mimetype }), reference.originalname);
    form.append('candidate', new Blob([new Uint8Array(candidate.buffer)], { type: candidate.mimetype }), candidate.originalname);

    let result: Response;
    try {
      result = await fetch(`${config.videoEngineUrl}/v1/videos/compare?sample_count=${count}`, {
        method: 'POST',
        body: form,
      });
    } catch {
      throw new BadGatewayException('Video engine is unavailable');
    }

    const payload = await result.json().catch(() => ({ detail: 'Invalid response from video engine' }));
    if (!result.ok) {
      throw new BadRequestException(payload.detail ?? 'Video comparison failed');
    }
    return payload;
  }
}
