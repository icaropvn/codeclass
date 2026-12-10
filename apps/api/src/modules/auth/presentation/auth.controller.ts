import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { setTimeout as delay } from 'node:timers/promises';
import { AuthService, sessionMaxAge } from '../application/auth.service';
import { readAuthConfig } from '../application/auth-config';
import {
  EmailDto,
  LoginDto,
  MessageDto,
  ProfileDto,
  RegisterDto,
  RegistrationDto,
  ResetPasswordDto,
  SessionUserDto,
  UpdateProfileDto,
  VerificationTokenDto,
} from './auth.dto';
import { AuthRateGuard, OriginGuard } from './auth.guards';
import { cookieName, sessionToken } from './session-cookie';
import { SessionGuard, type AuthenticatedRequest } from './session.guard';

@ApiTags('auth')
@UseGuards(OriginGuard, AuthRateGuard)
@Controller('auth')
export class AuthController {
  private readonly secure = readAuthConfig().production;
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('register')
  @ApiCreatedResponse({ type: RegistrationDto })
  @ApiBadRequestResponse()
  @ApiConflictResponse()
  register(@Body() body: RegisterDto): Promise<RegistrationDto> {
    return this.auth.register(body.name, body.email, body.password);
  }

  @Post('request-email-verification')
  @HttpCode(202)
  async requestEmailVerification(@Body() body: EmailDto): Promise<void> {
    await Promise.all([
      this.auth.requestEmailVerification(body.email),
      delay(750),
    ]);
  }

  @Post('confirm-email')
  @HttpCode(200)
  @ApiOkResponse({ type: MessageDto })
  @ApiBadRequestResponse()
  async confirmEmail(@Body() body: VerificationTokenDto): Promise<MessageDto> {
    await this.auth.confirmEmail(body.token);
    return { message: 'E-mail confirmado. Entre para continuar.' };
  }

  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: SessionUserDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUserDto> {
    const { token, user } = await this.auth.login(body.email, body.password);
    res.cookie(cookieName, token, {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'strict',
      path: '/',
      maxAge: sessionMaxAge,
    });
    return user;
  }

  @Get('me')
  @ApiOkResponse({ type: SessionUserDto })
  @ApiUnauthorizedResponse()
  async me(@Req() req: Request): Promise<SessionUserDto> {
    return (await this.auth.authenticate(sessionToken(req))).user;
  }

  @Get('profile')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ type: ProfileDto })
  profile(@Req() req: AuthenticatedRequest): Promise<ProfileDto> {
    return this.auth.profile(req.auth.user.id);
  }

  @Patch('profile')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ type: ProfileDto })
  @ApiBadRequestResponse()
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() body: UpdateProfileDto,
  ): Promise<ProfileDto> {
    return this.auth.updateProfile(req.auth.user.id, body);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOkResponse({ type: MessageDto })
  @ApiUnauthorizedResponse()
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MessageDto> {
    const session = await this.auth.authenticate(sessionToken(req));
    await this.auth.logout(session.sessionId);
    res.clearCookie(cookieName, {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'strict',
      path: '/',
    });
    return { message: 'Sessão encerrada.' };
  }

  @Post('forgot-password')
  @HttpCode(202)
  async forgot(@Body() body: EmailDto): Promise<void> {
    await Promise.all([this.auth.requestPasswordReset(body.email), delay(750)]);
  }

  @Post('reset-password')
  @HttpCode(200)
  @ApiOkResponse({ type: MessageDto })
  @ApiBadRequestResponse()
  async reset(@Body() body: ResetPasswordDto): Promise<MessageDto> {
    await this.auth.resetPassword(body.token, body.password);
    return { message: 'Senha alterada. Entre novamente.' };
  }
}
