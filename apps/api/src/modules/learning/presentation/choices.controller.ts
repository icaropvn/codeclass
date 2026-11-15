import {
  Body,
  Controller,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Max, Min } from 'class-validator';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../../auth/presentation/session.guard';
import { SubmissionRateGuard } from '../../submissions/presentation/submissions.guard';
import { ChoicesService } from '../application/choices.service';
export class ChoiceAnswerDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') requestKey!: string;
  @ApiProperty({ minimum: 0, maximum: 9 })
  @IsInt()
  @Min(0)
  @Max(9)
  option!: number;
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) contentVersion!: string;
}
export class ChoiceResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ACCEPTED', 'WRONG_ANSWER'] }) status!: string;
}
@ApiTags('choices')
@Controller('tracks/:trackId/activities/:activityId/answers')
@UseGuards(OriginGuard, SessionGuard, SubmissionRateGuard)
export class ChoicesController {
  constructor(
    @Inject(ChoicesService) private readonly choices: ChoicesService,
  ) {}
  @Post()
  @ApiCreatedResponse({ type: ChoiceResultDto })
  answer(
    @Req() req: AuthenticatedRequest,
    @Param('trackId', new ParseUUIDPipe({ version: '4' })) trackId: string,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() input: ChoiceAnswerDto,
  ) {
    return this.choices.answer(req.auth.user.id, trackId, activityId, input);
  }
}
