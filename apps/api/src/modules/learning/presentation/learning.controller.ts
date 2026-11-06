import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LearningService } from '../application/learning.service';
import {
  ActivityDetailDto,
  TrackDetailDto,
  TrackSummaryDto,
} from './learning.dto';

@ApiTags('learning')
@Controller('tracks')
export class LearningController {
  constructor(
    @Inject(LearningService) private readonly learning: LearningService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [TrackSummaryDto] })
  list(): Promise<TrackSummaryDto[]> {
    return this.learning.listTracks();
  }

  @Get(':trackId')
  @ApiOkResponse({ type: TrackDetailDto })
  @ApiBadRequestResponse()
  @ApiNotFoundResponse()
  track(
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
  ): Promise<TrackDetailDto> {
    return this.learning.getTrack(trackId);
  }

  @Get(':trackId/activities/:activityId')
  @ApiOkResponse({ type: ActivityDetailDto })
  @ApiBadRequestResponse()
  @ApiNotFoundResponse()
  activity(
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ActivityDetailDto> {
    return this.learning.getActivity(trackId, activityId);
  }
}
