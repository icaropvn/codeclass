import { ClassroomStudentActiveTimeDto } from './classrooms.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { OriginGuard } from '../../auth/presentation/auth.guards';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../../auth/presentation/session.guard';
import { ClassroomsService } from '../application/classrooms.service';
import {
  AcceptInvitationDto,
  ClassroomDto,
  ClassroomMemberDto,
  ClassroomAssignmentDto,
  ClassroomCollectiveDto,
  ClassroomAccuracyDto,
  ClassroomActivityResultsDto,
  ClassroomStudentActivityResultsDto,
  ClassroomAssignedXpDto,
  ClassroomStudentAssignedXpDto,
  ClassroomWeeklyProgressDto,
  ClassroomStudentTrackAccuracyDto,
  ClassroomAttemptPageDto,
  AttemptQueryDto,
  ArchiveClassroomDto,
  CreateAssignmentDto,
  CreateClassroomDto,
  InviteByCodeDto,
} from './classrooms.dto';
import { EmailDto, MessageDto } from '../../auth/presentation/auth.dto';
import { TimeZoneQueryDto } from '../../../platform/presentation/time-zone.dto';

@ApiTags('classrooms')
@UseGuards(OriginGuard, SessionGuard)
@Controller('classrooms')
export class ClassroomsController {
  constructor(
    @Inject(ClassroomsService) private readonly classrooms: ClassroomsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  list(@Req() req: AuthenticatedRequest): Promise<ClassroomDto[]> {
    return this.classrooms.list(req.auth.user.id);
  }

  @Get('enrolled')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomDto] })
  @ApiUnauthorizedResponse()
  enrolled(@Req() req: AuthenticatedRequest): Promise<ClassroomDto[]> {
    return this.classrooms.enrolled(req.auth.user.id);
  }

  @Post('invitations/accept')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: ClassroomDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  accept(
    @Req() req: AuthenticatedRequest,
    @Body() body: AcceptInvitationDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.accept(
      req.auth.user.id,
      req.auth.user.email,
      body.token,
    );
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: ClassroomDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  create(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateClassroomDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.create(req.auth.user.id, body.name);
  }

  @Patch(':classroomId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ClassroomDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  rename(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Body() body: CreateClassroomDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.rename(req.auth.user.id, classroomId, body.name);
  }

  @Put(':classroomId/archive')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ClassroomDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  setArchived(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Body() body: ArchiveClassroomDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.setArchived(
      req.auth.user.id,
      classroomId,
      body.archived,
    );
  }

  @Delete(':classroomId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<MessageDto> {
    return this.classrooms.remove(req.auth.user.id, classroomId);
  }

  @Post(':classroomId/invitations')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  invite(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Body() body: EmailDto,
  ): Promise<MessageDto> {
    return this.classrooms.invite(req.auth.user.id, classroomId, body);
  }

  @Post(':classroomId/invitations/by-code')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  inviteByCode(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Body() body: InviteByCodeDto,
  ): Promise<MessageDto> {
    return this.classrooms.invite(req.auth.user.id, classroomId, body);
  }

  @Get(':classroomId/members')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomMemberDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  members(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomMemberDto[]> {
    return this.classrooms.members(req.auth.user.id, classroomId);
  }

  @Delete(':classroomId/members/:studentId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<MessageDto> {
    return this.classrooms.removeMember(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/assignments')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomAssignmentDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  assignments(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomAssignmentDto[]> {
    return this.classrooms.assignments(req.auth.user.id, classroomId);
  }

  @Get(':classroomId/members/:studentId/performance')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomAssignmentDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  performance(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<ClassroomAssignmentDto[]> {
    return this.classrooms.performance(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/members/:studentId/track-accuracy')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomStudentTrackAccuracyDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  studentTrackAccuracy(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<ClassroomStudentTrackAccuracyDto[]> {
    return this.classrooms.studentTrackAccuracy(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/summary')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ClassroomCollectiveDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  collective(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomCollectiveDto[]> {
    return this.classrooms.collective(req.auth.user.id, classroomId);
  }

  @Get(':classroomId/accuracy')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ClassroomAccuracyDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  accuracy(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomAccuracyDto> {
    return this.classrooms.accuracy(req.auth.user.id, classroomId);
  }

  @Get(':classroomId/members/:studentId/activity-results')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Resultados individuais por atividade atribuída',
    description:
      'Somente para o mentor autorizado e aluno vinculado. A taxa considera tentativas elegíveis posteriores ao ingresso e à atribuição; turmas arquivadas usam resultados congelados.',
  })
  @ApiOkResponse({ type: [ClassroomStudentActivityResultsDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  studentActivityResults(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<ClassroomStudentActivityResultsDto[]> {
    return this.classrooms.studentActivityResults(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/activity-results')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Contagens de resultados por atividade atribuída',
    description:
      'Somente para o mentor autorizado. Conta resultados elegíveis posteriores à entrada e atribuição; turmas arquivadas usam os resultados congelados. A taxa de erro considera tentativas não aceitas entre as elegíveis e informa amostra insuficiente.',
  })
  @ApiOkResponse({ type: [ClassroomActivityResultsDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  activityResults(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomActivityResultsDto[]> {
    return this.classrooms.activityResults(req.auth.user.id, classroomId);
  }

  @Get(':classroomId/members/:studentId/active-time')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Tempo ativo estimado do aluno nas atividades atribuídas',
  })
  @ApiOkResponse({ type: ClassroomStudentActiveTimeDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  studentActiveTime(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<ClassroomStudentActiveTimeDto> {
    return this.classrooms.studentActiveTime(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/members/:studentId/assigned-activity-xp')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'XP individual nas atividades atribuídas à turma',
    description:
      'Somente para o mentor autorizado enquanto o aluno estiver vinculado; não inclui XP global. Arquivamentos antigos sem retrato retornam XP nulo.',
  })
  @ApiOkResponse({ type: ClassroomStudentAssignedXpDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  studentAssignedActivityXp(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
  ): Promise<ClassroomStudentAssignedXpDto> {
    return this.classrooms.studentAssignedActivityXp(
      req.auth.user.id,
      classroomId,
      studentId,
    );
  }

  @Get(':classroomId/assigned-activity-xp')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'XP dos alunos nas atividades atribuídas à turma',
    description:
      'Somente para o mentor autorizado; não inclui XP global. Arquivamentos antigos sem retrato retornam XP nulo.',
  })
  @ApiOkResponse({ type: ClassroomAssignedXpDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  assignedActivityXp(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
  ): Promise<ClassroomAssignedXpDto> {
    return this.classrooms.assignedActivityXp(req.auth.user.id, classroomId);
  }

  @Get(':classroomId/weekly-progress')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Conclusões semanais da turma e linha de base',
    description:
      'Somente para o mentor autorizado. Considera alunos atualmente vinculados e conclusões das atividades atribuídas; turmas arquivadas usam conclusões congeladas.',
  })
  @ApiOkResponse({ type: ClassroomWeeklyProgressDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  weeklyProgress(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Query() query: TimeZoneQueryDto,
  ): Promise<ClassroomWeeklyProgressDto> {
    return this.classrooms.weeklyProgress(
      req.auth.user.id,
      classroomId,
      query.timeZone,
    );
  }

  @Get(':classroomId/members/:studentId/assignments/:assignmentId/attempts')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ClassroomAttemptPageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  attempts(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Param('studentId', new ParseUUIDPipe({ version: '4' })) studentId: string,
    @Param('assignmentId', new ParseUUIDPipe({ version: '4' }))
    assignmentId: string,
    @Query() query: AttemptQueryDto,
  ): Promise<ClassroomAttemptPageDto> {
    return this.classrooms.attempts(
      req.auth.user.id,
      classroomId,
      studentId,
      assignmentId,
      query.cursor,
    );
  }

  @Post(':classroomId/assignments')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  assign(
    @Req() req: AuthenticatedRequest,
    @Param('classroomId', new ParseUUIDPipe({ version: '4' }))
    classroomId: string,
    @Body() body: CreateAssignmentDto,
  ): Promise<MessageDto> {
    return this.classrooms.assign(
      req.auth.user.id,
      classroomId,
      body.activityId,
      body.dueAt,
    );
  }
}
