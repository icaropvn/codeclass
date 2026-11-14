import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../../auth/presentation/session.guard';
import { PlansService } from '../application/plans.service';
import {
  LearningPlanDto,
  PlanStatusDto,
  SetLearningPlanDto,
  SetPlanStatusDto,
} from './plans.dto';

@ApiTags('plans')
@UseGuards(OriginGuard, SessionGuard)
@Controller('plans/academic-test')
export class PlansController {
  constructor(@Inject(PlansService) private readonly plans: PlansService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: PlanStatusDto })
  @ApiUnauthorizedResponse()
  status(@Req() req: AuthenticatedRequest): Promise<PlanStatusDto> {
    return this.plans.status(req.auth.user.id);
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: PlanStatusDto })
  @ApiUnauthorizedResponse()
  setStatus(
    @Req() req: AuthenticatedRequest,
    @Body() body: SetPlanStatusDto,
  ): Promise<PlanStatusDto> {
    return this.plans.setStatus(req.auth.user.id, body.active);
  }
}

@ApiTags('plans')
@UseGuards(OriginGuard, SessionGuard)
@Controller('plans/learning-test')
export class LearningPlansController {
  constructor(@Inject(PlansService) private readonly plans: PlansService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: LearningPlanDto })
  @ApiUnauthorizedResponse()
  status(@Req() req: AuthenticatedRequest): Promise<LearningPlanDto> {
    return this.plans.learningPlan(req.auth.user.id);
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: LearningPlanDto })
  @ApiUnauthorizedResponse()
  setStatus(
    @Req() req: AuthenticatedRequest,
    @Body() body: SetLearningPlanDto,
  ): Promise<LearningPlanDto> {
    return this.plans.setLearningPlan(req.auth.user.id, body.plan);
  }
}
