import {
  Controller,
  Get,
  Header,
  Inject,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../database/prisma.service';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../../modules/auth/presentation/session.guard';
import { ContentEditorService } from '../../modules/learning/application/content-editor.service';
import { gradingQueue } from './grading-queue';

class OperationsDto {
  @ApiProperty() queued!: number;
  @ApiProperty() running!: number;
  @ApiProperty() deferredAssessments!: number;
  @ApiProperty({ type: Date, nullable: true }) oldestPendingAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) oldestQueuedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) workerUpdatedAt!: Date | null;
  @ApiProperty() workerHealthy!: boolean;
}
@ApiTags('operations')
@Controller('operations')
@UseGuards(SessionGuard)
export class OperationsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentEditorService) private readonly editor: ContentEditorService,
  ) {}
  @Get('status')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: OperationsDto })
  status(@Req() req: AuthenticatedRequest) {
    return this.prisma.$transaction(async (tx) => {
      await this.editor.authorize(tx, {
        userId: req.auth.user.id,
        sessionId: req.auth.sessionId,
      });
      const queue = await gradingQueue(tx);
      const heartbeat = await tx.workerHeartbeat.findUnique({
        where: { name: 'grading' },
      });
      return {
        ...queue,
        workerUpdatedAt: heartbeat?.updatedAt ?? null,
        workerHealthy:
          !!heartbeat && Date.now() - heartbeat.updatedAt.getTime() < 120000,
      };
    });
  }
}
