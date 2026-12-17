import { AuthenticationStorage } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACCOUNT_ERASURE_LOG } from './application/ports/account-erasure-log.port.js';
import { CUSTOMER_PASSWORD_HASHER } from './application/ports/customer-password-hasher.port.js';
import { CUSTOMER_SESSIONS } from './application/ports/customer-sessions.port.js';
import { PHONE_ORDERS } from './application/ports/phone-orders.port.js';
import { RESET_TOKENS } from './application/ports/reset-tokens.port.js';
import { WISHLIST_PRODUCTS } from './application/ports/wishlist-products.port.js';
import { CUSTOMER_ACCOUNTS_REPOSITORY } from './domain/customer-accounts.repository.port.js';
import { PASSWORD_RESETS_REPOSITORY } from './domain/password-resets.repository.port.js';
import { SAVED_CARTS_REPOSITORY } from './domain/saved-carts.repository.port.js';
import { WISHLIST_REPOSITORY } from './domain/wishlist.repository.port.js';
import { CatalogWishlistProducts } from './infrastructure/catalog/catalog-wishlist-products.adapter.js';
import { CustomerOidcResolver } from './infrastructure/external/customer-oidc.resolver.js';
import { PackageCustomerSessions } from './infrastructure/external/package-customer-sessions.js';
import { FileAccountErasureLog } from './infrastructure/erasures/file-account-erasure-log.js';
import { OrdersPhoneLinks } from './infrastructure/orders/orders-phone-links.adapter.js';
import { CustomerAccountController } from './infrastructure/http/customer-account.controller.js';
import { CustomerAccountsStaffController } from './infrastructure/http/customer-accounts-staff.controller.js';
import { CustomerAuthController } from './infrastructure/http/customer-auth.controller.js';
import { CustomerCartController } from './infrastructure/http/customer-cart.controller.js';
import { CustomerOidcController } from './infrastructure/http/customer-oidc.controller.js';
import { CustomerWishlistController } from './infrastructure/http/customer-wishlist.controller.js';
import { PublicAccountOptionsController } from './infrastructure/http/public-account-options.controller.js';
import { PackageCustomerPasswordHasher } from './infrastructure/external/package-customer-password-hasher.js';
import { RandomResetTokens } from './infrastructure/external/random-reset-tokens.js';
import { CustomerSessionAuth } from './infrastructure/http/customer-session-auth.provider.js';
import { CustomerAccountOrmEntity } from './infrastructure/persistence/customer-account.orm-entity.js';
import { CustomerCartOrmEntity } from './infrastructure/persistence/customer-cart.orm-entity.js';
import { CustomerOidcLoginOrmEntity } from './infrastructure/persistence/customer-oidc-login.orm-entity.js';
import { CustomerSessionOrmEntity } from './infrastructure/persistence/customer-session.orm-entity.js';
import { PasswordResetOrmEntity } from './infrastructure/persistence/password-reset.orm-entity.js';
import { TypeOrmCustomerAccountsRepository } from './infrastructure/persistence/typeorm-customer-accounts.repository.js';
import { TypeOrmCustomerOidcStateStore } from './infrastructure/persistence/typeorm-customer-oidc-state.store.js';
import { TypeOrmCustomerSessionStore } from './infrastructure/persistence/typeorm-customer-session.store.js';
import { TypeOrmPasswordResetsRepository } from './infrastructure/persistence/typeorm-password-resets.repository.js';
import { TypeOrmSavedCartsRepository } from './infrastructure/persistence/typeorm-saved-carts.repository.js';
import { TypeOrmWishlistRepository } from './infrastructure/persistence/typeorm-wishlist.repository.js';
import { WishlistItemOrmEntity } from './infrastructure/persistence/wishlist-item.orm-entity.js';

import { SignUpCustomerUseCase } from './application/use-cases/sign-up-customer.use-case.js';
import { SignInCustomerUseCase } from './application/use-cases/sign-in-customer.use-case.js';
import { GetAccountUseCase } from './application/use-cases/get-account.use-case.js';
import { UpdateProfileUseCase } from './application/use-cases/update-profile.use-case.js';
import { ChangePasswordUseCase } from './application/use-cases/change-password.use-case.js';
import { SignOutCustomerUseCase } from './application/use-cases/sign-out-customer.use-case.js';
import { SignOutCustomerEverywhereUseCase } from './application/use-cases/sign-out-customer-everywhere.use-case.js';
import { SignInWithGoogleUseCase } from './application/use-cases/sign-in-with-google.use-case.js';
import { CreateResetLinkUseCase } from './application/use-cases/create-reset-link.use-case.js';
import { UseResetLinkUseCase } from './application/use-cases/use-reset-link.use-case.js';
import { GetSavedCartUseCase } from './application/use-cases/get-saved-cart.use-case.js';
import { ReplaceSavedCartUseCase } from './application/use-cases/replace-saved-cart.use-case.js';
import { SaveToWishlistUseCase } from './application/use-cases/save-to-wishlist.use-case.js';
import { RemoveFromWishlistUseCase } from './application/use-cases/remove-from-wishlist.use-case.js';
import { IsSavedUseCase } from './application/use-cases/is-saved.use-case.js';
import { ListWishlistUseCase } from './application/use-cases/list-wishlist.use-case.js';
import { SearchAccountsUseCase } from './application/use-cases/search-accounts.use-case.js';
import { ValidateWhatsAppUseCase } from './application/use-cases/validate-whatsapp.use-case.js';
import { DeleteAccountUseCase } from './application/use-cases/delete-account.use-case.js';
import { ConfigService } from '@nestjs/config';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { ACCOUNTS_SETTINGS } from './application/ports/accounts-settings.js';

const USE_CASES = [
  SignUpCustomerUseCase,
  SignInCustomerUseCase,
  GetAccountUseCase,
  UpdateProfileUseCase,
  ChangePasswordUseCase,
  SignOutCustomerUseCase,
  SignOutCustomerEverywhereUseCase,
  SignInWithGoogleUseCase,
  CreateResetLinkUseCase,
  UseResetLinkUseCase,
  GetSavedCartUseCase,
  ReplaceSavedCartUseCase,
  SaveToWishlistUseCase,
  RemoveFromWishlistUseCase,
  IsSavedUseCase,
  ListWishlistUseCase,
  SearchAccountsUseCase,
  ValidateWhatsAppUseCase,
  DeleteAccountUseCase,
];

const AUTH_STORES_REGISTRATION = Symbol('CustomerAuthStoresRegistration');

// Raíz de composición del contexto `accounts` (cuentas de clientas). Las opciones de la sesión las
// arma la raíz del paquete (`AuthenticationRootModule`); aquí se registran sus almacenes.
@Module({
  imports: [
    ClockModule,
    CatalogModule,
    OrdersModule,
    TypeOrmModule.forFeature([
      CustomerAccountOrmEntity,
      CustomerSessionOrmEntity,
      CustomerOidcLoginOrmEntity,
      PasswordResetOrmEntity,
      WishlistItemOrmEntity,
      CustomerCartOrmEntity,
    ]),
  ],
  controllers: [
    CustomerAuthController,
    CustomerOidcController,
    PublicAccountOptionsController,
    CustomerAccountController,
    CustomerCartController,
    CustomerWishlistController,
    CustomerAccountsStaffController,
  ],
  providers: [
    { provide: CUSTOMER_ACCOUNTS_REPOSITORY, useClass: TypeOrmCustomerAccountsRepository },
    { provide: PASSWORD_RESETS_REPOSITORY, useClass: TypeOrmPasswordResetsRepository },
    { provide: WISHLIST_REPOSITORY, useClass: TypeOrmWishlistRepository },
    { provide: SAVED_CARTS_REPOSITORY, useClass: TypeOrmSavedCartsRepository },
    { provide: CUSTOMER_PASSWORD_HASHER, useClass: PackageCustomerPasswordHasher },
    { provide: RESET_TOKENS, useClass: RandomResetTokens },
    { provide: CUSTOMER_SESSIONS, useClass: PackageCustomerSessions },
    { provide: WISHLIST_PRODUCTS, useClass: CatalogWishlistProducts },
    { provide: PHONE_ORDERS, useClass: OrdersPhoneLinks },
    TypeOrmCustomerSessionStore,
    TypeOrmCustomerOidcStateStore,
    {
      // El paquete exige registrar los almacenes antes de arrancar.
      provide: AUTH_STORES_REGISTRATION,
      inject: [AuthenticationStorage, TypeOrmCustomerSessionStore, TypeOrmCustomerOidcStateStore],
      useFactory: (
        storage: AuthenticationStorage,
        sessions: TypeOrmCustomerSessionStore,
        oidcStates: TypeOrmCustomerOidcStateStore
      ) => storage.registerSource({ sessions, oidcStates }),
    },
    {
      provide: ACCOUNTS_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        shopPublicUrl: config.get('SHOP_PUBLIC_URL', { infer: true }),
      }),
    },
    {
      // El registro de cuentas borradas vive en un archivo fuera de la base (D11).
      provide: ACCOUNT_ERASURE_LOG,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new FileAccountErasureLog(config.get('ERASURE_LOG_PATH', { infer: true })),
    },
    CustomerSessionAuth,
    CustomerOidcResolver,
    ...USE_CASES,
  ],
  exports: [
    CUSTOMER_ACCOUNTS_REPOSITORY,
    PASSWORD_RESETS_REPOSITORY,
    WISHLIST_REPOSITORY,
    SAVED_CARTS_REPOSITORY,
    CUSTOMER_PASSWORD_HASHER,
    RESET_TOKENS,
    CUSTOMER_SESSIONS,
    ACCOUNTS_SETTINGS,
    ACCOUNT_ERASURE_LOG,
    ...USE_CASES,
  ],
})
export class AccountsModule {}
