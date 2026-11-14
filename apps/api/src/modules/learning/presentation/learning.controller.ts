import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import {
  OptionalSessionGuard,
  SessionGuard,
} from '../../auth/presentation/session.guard';
import type {
  AuthenticatedRequest,
  OptionalAuthenticatedRequest,
} from '../../auth/presentation/session.guard';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiConflictResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { LearningService } from '../application/learning.service';
import {
  ActivityDetailDto,
  TrackDetailDto,
  TrackSummaryDto,
  DraftDto,
  SaveDraftDto,
} from './learning.dto';

@ApiTags('learning')
@Controller('tracks')
export class LearningController {
  constructor(
    @Inject(LearningService) private readonly learning: LearningService,
  ) {}

  @Get()
  @UseGuards(OptionalSessionGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [TrackSummaryDto] })
  list(@Req() req: OptionalAuthenticatedRequest): Promise<TrackSummaryDto[]> {
    return this.learning.listTracks(req.auth?.user.id ?? null);
  }

  @Get(':trackId')
  @UseGuards(OptionalSessionGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TrackDetailDto })
  @ApiBadRequestResponse()
  @ApiNotFoundResponse()
  track(
    @Req() req: OptionalAuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
  ): Promise<TrackDetailDto> {
    return this.learning.getTrack(trackId, req.auth?.user.id ?? null);
  }

  @Get(':trackId/activities/:activityId')
  @UseGuards(OptionalSessionGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ActivityDetailDto })
  @ApiBadRequestResponse()
  @ApiNotFoundResponse()
  activity(
    @Req() req: OptionalAuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ActivityDetailDto> {
    return this.learning.getActivity(
      trackId,
      activityId,
      req.auth?.user.id ?? null,
    );
  }

  @Get(':trackId/activities/:activityId/draft')
  @Header('Cache-Control', 'no-store')
  @UseGuards(OriginGuard, SessionGuard)
  @ApiOkResponse({ type: DraftDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  draft(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<DraftDto> {
    return this.learning.getDraft(req.auth.user.id, trackId, activityId);
  }

  @Put(':trackId/activities/:activityId/draft')
  @Header('Cache-Control', 'no-store')
  @UseGuards(OriginGuard, SessionGuard)
  @ApiOkResponse({ type: DraftDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  saveDraft(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() body: SaveDraftDto,
  ): Promise<DraftDto> {
    return this.learning.saveDraft(
      req.auth.user.id,
      trackId,
      activityId,
      body.sourceCode,
      body.expectedVersion,
      body.contentVersion ?? null,
    );
  }
}
