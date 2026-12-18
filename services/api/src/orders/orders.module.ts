import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CustomersModule } from '../customers/customers.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { CATALOG_PRICING } from './application/ports/catalog-pricing.port.js';
import { CUSTOMER_DIRECTORY } from './application/ports/customer-directory.port.js';
import { LINE_DESCRIPTIONS } from './application/ports/line-descriptions.port.js';
import { ORDER_RESERVATIONS } from './application/ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from './application/ports/order-settings.js';
import { RETURN_RESTOCK } from './application/ports/return-restock.port.js';
import { SETTLE_WAITER } from './application/ports/settle-waiter.port.js';
import { SHELF_LOCATIONS } from './application/ports/shelf-locations.port.js';
import { AdvanceDeliveryUseCase } from './application/use-cases/advance-delivery.use-case.js';
import {
  ExtendChatOrdersForAttachmentUseCase,
  HoldChatOrdersUseCase,
  HoldOrderForCollectionUseCase,
  ReleaseChatOrdersHoldUseCase,
} from './application/use-cases/chat-order-holds.use-cases.js';
import { ClaimOrderUseCase } from './application/use-cases/claim-order.use-case.js';
import { CancelOrderUseCase } from './application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from './application/use-cases/confirm-payment.use-case.js';
import { DescribeOrderLinesUseCase } from './application/use-cases/describe-order-lines.use-case.js';
import { DescribeStaffOrderUseCase } from './application/use-cases/describe-staff-order.use-case.js';
import { GetOrderContactUseCase } from './application/use-cases/get-order-contact.use-case.js';
import { GetOrderUseCase } from './application/use-cases/get-order.use-case.js';
import { GetDispatchBoardUseCase } from './application/use-cases/get-dispatch-board.use-case.js';
import { GetOrderHistoryUseCase } from './application/use-cases/get-order-history.use-case.js';
import { GetOrderAccountLinkUseCase } from './application/use-cases/get-order-account-link.use-case.js';
import { GetCheckoutRulesUseCase } from './application/use-cases/get-checkout-rules.use-case.js';
import { FindPublicOrderIdUseCase } from './application/use-cases/find-public-order-id.use-case.js';
import { FindChatOrderUseCase } from './application/use-cases/find-chat-order.use-case.js';
import { GetPublicOrderUseCase } from './application/use-cases/get-public-order.use-case.js';
import { IssueCartUseCase } from './application/use-cases/issue-cart.use-case.js';
import { LinkWebOrdersByPhoneUseCase } from './application/use-cases/link-web-orders-by-phone.use-case.js';
import { ListAccountOrdersUseCase } from './application/use-cases/list-account-orders.use-case.js';
import { ListChatOrdersUseCase } from './application/use-cases/list-chat-orders.use-case.js';
import { ListOrdersUseCase } from './application/use-cases/list-orders.use-case.js';
import { OrderProblemUseCase } from './application/use-cases/order-problem.use-case.js';
import { PlaceOrderUseCase } from './application/use-cases/place-order.use-case.js';
import { ReturnOrderUseCase } from './application/use-cases/return-order.use-case.js';
import { OpenRefundUseCase } from './application/use-cases/open-refund.use-case.js';
import { ReopenRefundUseCase } from './application/use-cases/reopen-refund.use-case.js';
import { SettleRefundUseCase } from './application/use-cases/settle-refund.use-case.js';
import { VoidRefundUseCase } from './application/use-cases/void-refund.use-case.js';
import { SetDeliveryUseCase } from './application/use-cases/set-delivery.use-case.js';
import { SetOrderTextUseCase } from './application/use-cases/set-order-text.use-case.js';
import { StepBackDeliveryUseCase } from './application/use-cases/step-back-delivery.use-case.js';
import { PlaceWebOrderUseCase } from './application/use-cases/place-web-order.use-case.js';
import { ReadCartUseCase } from './application/use-cases/read-cart.use-case.js';
import { ReconcileOpenOrdersUseCase } from './application/use-cases/reconcile-open-orders.use-case.js';
import { ReconcileOrderUseCase } from './application/use-cases/reconcile-order.use-case.js';
import { ACCOUNT_ORDERS_READER } from './domain/account-orders.reader.port.js';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { DISPATCH_BOARD_READER } from './domain/dispatch-board.reader.port.js';
import { ORDER_ACCOUNT_LINKS } from './domain/order-account-links.port.js';
import { ORDER_DESK_READER } from './domain/order-desk.reader.port.js';
import { ORDER_HISTORY_READER } from './domain/order-history.reader.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { ReservationEventsSubscriber } from './infrastructure/events/reservation-events.subscriber.js';
import { CustomersDirectoryAdapter } from './infrastructure/customers/customers-directory.adapter.js';
import { InventoryOrderReservationsAdapter } from './infrastructure/inventory/inventory-order-reservations.adapter.js';
import { SqlAccountOrdersReader } from './infrastructure/persistence/sql-account-orders.reader.js';
import { SqlCatalogPricing } from './infrastructure/persistence/sql-catalog-pricing.js';
import { SqlDispatchBoardReader } from './infrastructure/persistence/sql-dispatch-board.reader.js';
import { SqlLineDescriptions } from './infrastructure/persistence/sql-line-descriptions.js';
import { SqlOrderAccountLinks } from './infrastructure/persistence/sql-order-account-links.js';
import { SqlOrderDeskReader } from './infrastructure/persistence/sql-order-desk.reader.js';
import { SqlOrderHistoryReader } from './infrastructure/persistence/sql-order-history.reader.js';
import { SqlReturnRestock } from './infrastructure/persistence/sql-return-restock.js';
import { SqlShelfLocations } from './infrastructure/persistence/sql-shelf-locations.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';
import { CartsController } from './infrastructure/http/carts.controller.js';
import { CustomerOrdersController } from './infrastructure/http/customer-orders.controller.js';
import { OrderDispatchController } from './infrastructure/http/order-dispatch.controller.js';
import { OrderRefundsController } from './infrastructure/http/order-refunds.controller.js';
import { OrdersController } from './infrastructure/http/orders.controller.js';
import { PublicCartsController } from './infrastructure/http/public-carts.controller.js';
import { PublicCheckoutRulesController } from './infrastructure/http/public-checkout-rules.controller.js';
import { PublicOrdersController } from './infrastructure/http/public-orders.controller.js';
import { OrdersReconciler } from './infrastructure/queue/orders-reconciler.js';
import { PollingSettleWaiter } from './infrastructure/settle/polling-settle-waiter.js';

// Los valores de la aplicación de pedidos (D12). `settlePollMs` es fijo: no es variable de entorno.
const orderSettings = (config: ConfigService<Env, true>): OrderSettings => ({
  maxPairsPerCustomer: config.get('ORDER_MAX_PAIRS_PER_CUSTOMER', { infer: true }),
  settleWaitMs: config.get('ORDER_SETTLE_WAIT_MS', { infer: true }),
  settlePollMs: 100,
  reservingTimeoutSeconds: config.get('ORDER_RESERVING_TIMEOUT_SECONDS', { infer: true }),
  cartMaxLines: config.get('CART_MAX_LINES', { infer: true }),
  cartMaxUnits: config.get('CART_MAX_UNITS', { infer: true }),
  cartTtlSeconds: config.get('CART_TTL_SECONDS', { infer: true }),
  holdSeconds: config.get('RESERVATION_TTL_SECONDS', { infer: true }),
  webHoldPairsLimit: config.get('WEB_HOLD_PAIRS_LIMIT', { infer: true }),
});

const USE_CASES = [
  PlaceOrderUseCase,
  ConfirmPaymentUseCase,
  CancelOrderUseCase,
  ReconcileOrderUseCase,
  ReconcileOpenOrdersUseCase,
  GetOrderUseCase,
  GetOrderContactUseCase,
  IssueCartUseCase,
  ReadCartUseCase,
  DescribeOrderLinesUseCase,
  ListOrdersUseCase,
  PlaceWebOrderUseCase,
  GetPublicOrderUseCase,
  FindPublicOrderIdUseCase,
  FindChatOrderUseCase,
  ListChatOrdersUseCase,
  GetCheckoutRulesUseCase,
  ListAccountOrdersUseCase,
  ClaimOrderUseCase,
  GetOrderAccountLinkUseCase,
  LinkWebOrdersByPhoneUseCase,
  AdvanceDeliveryUseCase,
  SetDeliveryUseCase,
  ...[StepBackDeliveryUseCase, SetOrderTextUseCase, OrderProblemUseCase, ReturnOrderUseCase],
  ...[DescribeStaffOrderUseCase, GetDispatchBoardUseCase, GetOrderHistoryUseCase],
  ...[OpenRefundUseCase, SettleRefundUseCase, ReopenRefundUseCase, VoidRefundUseCase],
  HoldChatOrdersUseCase,
  ReleaseChatOrdersHoldUseCase,
  ExtendChatOrdersForAttachmentUseCase,
  HoldOrderForCollectionUseCase,
];

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación. Exporta
// solo lo que el agente del bloque 2 llamará dentro del proceso; ni repositorios ni puertos (D1).
@Module({
  imports: [InventoryModule, CustomersModule, ClockModule],
  controllers: [
    ...[PublicCartsController, PublicOrdersController, PublicCheckoutRulesController],
    // `OrderDispatchController` va antes que `OrdersController`: `GET /orders/dispatch` no es `:id`.
    ...[CartsController, OrderDispatchController, OrdersController, CustomerOrdersController],
    OrderRefundsController,
  ],
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
    { provide: CATALOG_PRICING, useClass: SqlCatalogPricing },
    { provide: ORDER_DESK_READER, useClass: SqlOrderDeskReader },
    { provide: DISPATCH_BOARD_READER, useClass: SqlDispatchBoardReader },
    { provide: ORDER_HISTORY_READER, useClass: SqlOrderHistoryReader },
    { provide: SHELF_LOCATIONS, useClass: SqlShelfLocations },
    { provide: RETURN_RESTOCK, useClass: SqlReturnRestock },
    { provide: ACCOUNT_ORDERS_READER, useClass: SqlAccountOrdersReader },
    { provide: ORDER_ACCOUNT_LINKS, useClass: SqlOrderAccountLinks },
    { provide: LINE_DESCRIPTIONS, useClass: SqlLineDescriptions },
    { provide: ORDER_RESERVATIONS, useClass: InventoryOrderReservationsAdapter },
    { provide: CUSTOMER_DIRECTORY, useClass: CustomersDirectoryAdapter },
    { provide: ORDER_SETTINGS, inject: [ConfigService], useFactory: orderSettings },
    { provide: SETTLE_WAITER, useClass: PollingSettleWaiter },
    ...USE_CASES,
    OrdersReconciler,
    ReservationEventsSubscriber,
  ],
  exports: [
    ...[PlaceOrderUseCase, ReadCartUseCase],
    ...[FindChatOrderUseCase, ListChatOrdersUseCase],
    LinkWebOrdersByPhoneUseCase,
    ...[HoldChatOrdersUseCase, ReleaseChatOrdersHoldUseCase, ExtendChatOrdersForAttachmentUseCase],
  ],
})
export class OrdersModule {}
