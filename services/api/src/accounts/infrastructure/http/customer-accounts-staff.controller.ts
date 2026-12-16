import { CurrentUser } from '@nestjs/authentication';
import { Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type {
  ResetLinkResult,
  SearchAccountsResult,
  ValidateWhatsAppResult,
} from '../../application/dtos/account.dtos.js';
import { CreateResetLinkUseCase } from '../../application/use-cases/create-reset-link.use-case.js';
import { DeleteAccountUseCase } from '../../application/use-cases/delete-account.use-case.js';
import { SearchAccountsUseCase } from '../../application/use-cases/search-accounts.use-case.js';
import { ValidateWhatsAppUseCase } from '../../application/use-cases/validate-whatsapp.use-case.js';
import {
  accountIdSchema,
  type SearchQueryDto,
  searchQuerySchema,
  searchTextOf,
} from './customer-accounts-staff.schemas.js';
import { NoStore } from './no-store.decorator.js';

// Quien del equipo hace la llamada: solo se lee su id (esta capa no importa nada de `identity`).
interface StaffActor {
  readonly id: { readonly value: string };
}

// Rutas del equipo sobre las cuentas de clientas (D5, D9, D10, D16). Cada ruta lleva `@Roles`: una
// ruta del personal nunca abre con la sesión de una clienta.
@Controller('customer-accounts')
export class CustomerAccountsStaffController {
  constructor(
    private readonly search: SearchAccountsUseCase,
    private readonly validate: ValidateWhatsAppUseCase,
    private readonly createLink: CreateResetLinkUseCase,
    private readonly deleteAccount: DeleteAccountUseCase
  ) {}

  @Roles('GERENTE', 'ATENCION')
  @NoStore()
  @Get()
  find(@Query({ schema: searchQuerySchema }) query: SearchQueryDto): Promise<SearchAccountsResult> {
    return this.search.execute({ q: searchTextOf(query) });
  }

  // 201: el enlace queda creado y en esta respuesta va el único token en claro.
  @Roles('GERENTE', 'ATENCION')
  @NoStore()
  @Post(':id/reset-links')
  resetLink(
    @Param('id', { schema: accountIdSchema }) id: string,
    @CurrentUser() staff: StaffActor
  ): Promise<ResetLinkResult> {
    return this.createLink.execute({ accountId: id, createdBy: staff.id.value });
  }

  @Roles('GERENTE', 'ATENCION')
  @NoStore()
  @HttpCode(200)
  @Post(':id/whatsapp-validation')
  validateWhatsApp(
    @Param('id', { schema: accountIdSchema }) id: string,
    @CurrentUser() staff: StaffActor
  ): Promise<ValidateWhatsAppResult> {
    return this.validate.execute({ accountId: id, by: staff.id.value });
  }

  @Roles('GERENTE')
  @HttpCode(204)
  @Delete(':id')
  async remove(@Param('id', { schema: accountIdSchema }) id: string): Promise<void> {
    await this.deleteAccount.execute({ accountId: id });
  }
}
