export interface RegisterCustomerCommand {
  readonly phone: string;
  readonly name: string | null;
}

export interface RegisterCustomerResult {
  readonly customerId: string;
  readonly phone: string;
  readonly name: string | null;
}

export interface CustomerView {
  readonly id: string;
  readonly phone: string;
  readonly name: string | null;
}
