import type { CheckoutQuote, OrderReceipt } from '@roylux/shared';

export type CheckoutPhase =
  | 'editing'
  | 'reviewing'
  | 'submitting'
  | 'checking'
  | 'confirmed'
  | 'error';

export interface CheckoutMachineState {
  readonly phase: CheckoutPhase;
  readonly quote: CheckoutQuote | null;
  readonly receipt: OrderReceipt | null;
  readonly recovered: boolean;
  readonly message: string | null;
  readonly canRetrySameOrder: boolean;
}

export const INITIAL_CHECKOUT_STATE: CheckoutMachineState = {
  phase: 'editing',
  quote: null,
  receipt: null,
  recovered: false,
  message: null,
  canRetrySameOrder: false,
};
