import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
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
import { ContentEditorService } from '../application/content-editor.service';
import {
  ContentActivityDto,
  ActivityPublicationDto,
  ContentEditResultDto,
  ContentVersionDto,
  ContentTrackDto,
  CreateActivityDto,
  CreatedContentActivityDto,
  EditActivityDto,
  RestoreActivityVersionDto,
  SetActivityPublicationDto,
} from './content-editor.dto';

@ApiTags('content-editor')
@Controller('content/activities')
@UseGuards(OriginGuard, SessionGuard)
export class ContentEditorController {
  constructor(
    @Inject(ContentEditorService) private readonly editor: ContentEditorService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Listar trilhas e atividades para administração' })
  @ApiOkResponse({ type: [ContentTrackDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  list(@Req() req: AuthenticatedRequest): Promise<ContentTrackDto[]> {
    return this.editor.list({
      userId: req.auth.user.id,
      sessionId: req.auth.sessionId,
    });
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Criar atividade em rascunho e preservar a versão inicial',
  })
  @ApiCreatedResponse({ type: CreatedContentActivityDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  create(
    @Req() req: AuthenticatedRequest,
    @Body() input: CreateActivityDto,
  ): Promise<CreatedContentActivityDto> {
    return this.editor.create(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      input,
    );
  }

  @Get(':activityId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Consultar atividade para edição autorizada, sem casos privados',
  })
  @ApiOkResponse({ type: ContentActivityDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  read(
    @Req() req: AuthenticatedRequest,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ContentActivityDto> {
    return this.editor.read(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      activityId,
    );
  }

  @Get(':activityId/versions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Consultar versões preservadas, sem casos privados',
  })
  @ApiOkResponse({ type: [ContentVersionDto] })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  history(
    @Req() req: AuthenticatedRequest,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
  ): Promise<ContentVersionDto[]> {
    return this.editor.history(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      activityId,
    );
  }

  @Put(':activityId/publication')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Publicar ou despublicar uma atividade autorizada' })
  @ApiOkResponse({ type: ActivityPublicationDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  setPublication(
    @Req() req: AuthenticatedRequest,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() input: SetActivityPublicationDto,
  ): Promise<ActivityPublicationDto> {
    return this.editor.setPublication(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      activityId,
      input,
    );
  }

  @Put(':activityId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Editar atividade e preservar as versões; casos privados são apenas recebidos',
  })
  @ApiOkResponse({ type: ContentEditResultDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  edit(
    @Req() req: AuthenticatedRequest,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Body() input: EditActivityDto,
  ): Promise<ContentEditResultDto> {
    return this.editor.edit(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      activityId,
      input,
    );
  }

  @Post(':activityId/versions/:versionId/restore')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Restaurar uma versão como nova edição sem retornar casos privados',
  })
  @ApiOkResponse({ type: ContentEditResultDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  restore(
    @Req() req: AuthenticatedRequest,
    @Param('activityId', new ParseUUIDPipe({ version: '4' }))
    activityId: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
    @Body() input: RestoreActivityVersionDto,
  ): Promise<ContentEditResultDto> {
    return this.editor.restore(
      { userId: req.auth.user.id, sessionId: req.auth.sessionId },
      activityId,
      versionId,
      input,
    );
  }
}
