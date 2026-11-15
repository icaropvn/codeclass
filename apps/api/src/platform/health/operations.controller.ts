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
class OperationsDto {
  @ApiProperty() queued!: number;
  @ApiProperty() running!: number;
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
      const queued = await tx.submission.count({ where: { status: 'QUEUED' } });
      const running = await tx.submission.count({
        where: { status: 'RUNNING' },
      });
      const oldest = await tx.submission.findFirst({
        where: { status: 'QUEUED' },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      });
      const heartbeat = await tx.workerHeartbeat.findUnique({
        where: { name: 'grading' },
      });
      return {
        queued,
        running,
        oldestQueuedAt: oldest?.createdAt ?? null,
        workerUpdatedAt: heartbeat?.updatedAt ?? null,
        workerHealthy:
          !!heartbeat && Date.now() - heartbeat.updatedAt.getTime() < 120000,
      };
    });
  }
}
