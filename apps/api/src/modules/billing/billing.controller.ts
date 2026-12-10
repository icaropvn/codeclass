import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Get,
  Req,
  Res,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/presentation/session.guard';
import { OriginGuard, AuthRateGuard } from '../auth/presentation/auth.guards';
import { BillingService } from './billing.service';
class CheckoutDto {
  @ApiProperty({ enum: ['ESTUDANTE', 'ACADEMICO'] })
  @IsIn(['ESTUDANTE', 'ACADEMICO'])
  plan!: 'ESTUDANTE' | 'ACADEMICO';
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') requestKey!: string;
}
class BillingStatusDto {
  @ApiProperty() plan!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: Date, nullable: true }) validUntil!: Date | null;
  @ApiProperty() cancelAtPeriodEnd!: boolean;
}
@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    @Inject(BillingService) private readonly billing: BillingService,
  ) {}
  @Get('subscription')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ type: BillingStatusDto })
  @ApiNoContentResponse({ description: 'Assinaturas desativadas no ambiente.' })
  async status(
    @Req() r: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const subscription = await this.billing.status(r.auth.user.id);
    if (subscription === null) res.status(HttpStatus.NO_CONTENT);
    return subscription;
  }
  @Post('checkout')
  @UseGuards(OriginGuard, SessionGuard, AuthRateGuard)
  @ApiOkResponse({
    schema: { type: 'object', properties: { url: { type: 'string' } } },
  })
  checkout(@Req() r: AuthenticatedRequest, @Body() input: CheckoutDto) {
    return this.billing.checkout(r.auth.user.id, input.plan, input.requestKey);
  }
  @Post('subscription/cancel')
  @UseGuards(OriginGuard, SessionGuard, AuthRateGuard)
  cancel(@Req() r: AuthenticatedRequest) {
    return this.billing.cancel(r.auth.user.id);
  }
  @Post('webhook')
  @HttpCode(200)
  webhook(
    @Req() r: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!r.rawBody) throw new BadRequestException();
    return this.billing.webhook(r.rawBody, signature);
  }
}
