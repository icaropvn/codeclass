import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiCreatedResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../../auth/presentation/session.guard';
import { TracksService } from '../application/tracks.service';
export class TrackWriteDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(100) title!: string;
  @ApiProperty() @IsString() @MaxLength(10000) description!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(100) topic!: string;
  @ApiProperty({ enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] })
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])
  difficulty!: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  @ApiProperty() @IsInt() @Min(1) @Max(2147483646) position!: number;
  @ApiProperty() @IsBoolean() published!: boolean;
}
export class TrackEditDto extends TrackWriteDto {
  @ApiProperty() @IsInt() @Min(1) expectedRevision!: number;
}
export class ManagedTrackDto extends TrackWriteDto {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
}
@ApiTags('content-tracks')
@Controller('content/tracks')
@UseGuards(OriginGuard, SessionGuard)
export class TracksController {
  constructor(@Inject(TracksService) private readonly tracks: TracksService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ManagedTrackDto] })
  list(@Req() req: AuthenticatedRequest) {
    return this.tracks.list({
      userId: req.auth.user.id,
      sessionId: req.auth.sessionId,
    });
  }
  @Post()
  @ApiCreatedResponse({ type: ManagedTrackDto })
  create(@Req() req: AuthenticatedRequest, @Body() input: TrackWriteDto) {
    return this.tracks.write(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      input,
    );
  }
  @Put(':id')
  @ApiOkResponse({ type: ManagedTrackDto })
  edit(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: TrackEditDto,
  ) {
    return this.tracks.write(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      input,
      id,
    );
  }
}
