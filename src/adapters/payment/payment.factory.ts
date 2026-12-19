import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaystackAdapter } from './paystack/paystack.adapter';
import { FlutterwaveAdapter } from './flutterwave/flutterwave.adapter';
import { GatewayUnavailableError } from './gateway-errors';
import { BankListItem, NameEnquiryResponse, PaymentInitiatePayload, PaymentVerifyResponse } from '../../types/interfaces';

export enum PaymentGatewayEnum {
  PAYSTACK = 'paystack',
  FLUTTERWAVE = 'flutterwave',
}

const COOLDOWN_MS = 60_000;

@Injectable()
export class PaymentFactory {
  private readonly logger = new Logger(PaymentFactory.name);
  private readonly downUntil: Partial<Record<PaymentGatewayEnum, number>> = {};

  constructor(
    private readonly configService: ConfigService,
    private readonly paystackAdapter: PaystackAdapter,
    private readonly flutterwaveAdapter: FlutterwaveAdapter,
  ) {}

  private adapter(name: PaymentGatewayEnum) {
    return name === PaymentGatewayEnum.FLUTTERWAVE ? this.flutterwaveAdapter : this.paystackAdapter;
  }

  private get primary(): PaymentGatewayEnum {
    const g = this.configService.get<string>('common.payment.gateway');
    return g === PaymentGatewayEnum.FLUTTERWAVE ? PaymentGatewayEnum.FLUTTERWAVE : PaymentGatewayEnum.PAYSTACK;
  }

  private get fallbackEnabled(): boolean {
    return this.configService.get<string>('common.payment.fallbackEnabled') !== 'false';
  }

  private isConfigured(g: PaymentGatewayEnum): boolean {
    return g === PaymentGatewayEnum.FLUTTERWAVE
      ? !!this.configService.get<string>('common.payment.flutterwave.secretKey')
      : !!this.configService.get<string>('common.payment.paystack.secretKey');
  }

  /** Primary first, other gateway second; a gateway in cooldown is pushed to the back. */
  private order(): PaymentGatewayEnum[] {
    const primary = this.primary;
    const other = primary === PaymentGatewayEnum.PAYSTACK ? PaymentGatewayEnum.FLUTTERWAVE : PaymentGatewayEnum.PAYSTACK;
    let list = this.fallbackEnabled ? [primary, other] : [primary];
    list = list.filter((g) => this.isConfigured(g) || g === primary);
    const now = Date.now();
    return list.sort((a, b) => ((this.downUntil[a] ?? 0) > now ? 1 : 0) - ((this.downUntil[b] ?? 0) > now ? 1 : 0));
  }

  private markDown(g: PaymentGatewayEnum) {
    this.downUntil[g] = Date.now() + COOLDOWN_MS;
  }

  /** Tries the primary gateway; falls back ONLY if the gateway itself is down. Returns `gateway` so callers can store it. */
  async initiatePayment(payload: PaymentInitiatePayload) {
    let lastError: unknown;
    for (const g of this.order()) {
      try {
        const res = await this.adapter(g).initiatePayment(payload);
        return { ...res, gateway: g };
      } catch (err) {
        if (err instanceof GatewayUnavailableError) {
          this.logger.warn(`${g} unavailable (${err.message}) — trying fallback`);
          this.markDown(g);
          lastError = err;
          continue;
        }
        throw err;
      }
    }
    this.logger.error(`All payment gateways failed: ${(lastError as Error)?.message}`);
    throw new ServiceUnavailableException('Payments are temporarily unavailable. Please try again shortly.');
  }

  /** A reference only exists at the gateway that created it. Pass `gateway` when known. */
  async verifyPayment(reference: string, gateway?: string): Promise<PaymentVerifyResponse> {
    const candidates = gateway
      ? [gateway as PaymentGatewayEnum]
      : [PaymentGatewayEnum.PAYSTACK, PaymentGatewayEnum.FLUTTERWAVE].filter((g) => this.isConfigured(g));
    let lastError: unknown;
    for (const g of candidates) {
      try {
        const res = await this.adapter(g).verifyPayment(reference);
        if (res?.status || gateway) return res;
        lastError = lastError ?? new Error('Not successful');
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError ?? new Error('Payment verification failed');
  }

    getBankList(): Promise<BankListItem[]> {
    return this.paystackAdapter.getBankList(); // payouts run on Paystack, so use its bank codes
  }

    nameEnquiry(account_number: string, bank_code: string): Promise<NameEnquiryResponse> {
    return this.paystackAdapter.nameEnquiry(account_number, bank_code);
  }

   /** Refund through the gateway that took the money; if unknown, try the primary first, then the other. */
  async initiateRefund(reference: string, amount?: number, gateway?: string): Promise<boolean> {
    const first = (gateway as PaymentGatewayEnum) || this.primary;
    const second =
      first === PaymentGatewayEnum.FLUTTERWAVE ? PaymentGatewayEnum.PAYSTACK : PaymentGatewayEnum.FLUTTERWAVE;
    try {
      return await this.adapter(first).initiateRefund(reference, amount);
    } catch (err) {
      if (gateway) throw err; // we know where the money went, so don't try elsewhere
      this.logger.warn(`${first} refund failed for ${reference}, trying ${second}`);
      return this.adapter(second).initiateRefund(reference, amount);
    }
  }
  // getBankList(): Promise<BankListItem[]> {
  //   return this.adapter(this.primary).getBankList();
  // }

  // nameEnquiry(account_number: string, bank_code: string): Promise<NameEnquiryResponse> {
  //   return this.adapter(this.primary).nameEnquiry(account_number, bank_code);
  // }

  /** Refund through the gateway that took the money; if unknown, try Paystack then Flutterwave. */
  // async initiateRefund(reference: string, amount?: number, gateway?: string): Promise<boolean> {
  //   if (gateway === PaymentGatewayEnum.FLUTTERWAVE) return this.flutterwaveAdapter.initiateRefund(reference, amount);
  //   try {
  //     return await this.paystackAdapter.initiateRefund(reference, amount);
  //   } catch (err) {
  //     if (gateway) throw err;
  //     this.logger.warn(`Paystack refund failed for ${reference}, trying Flutterwave`);
  //     return this.flutterwaveAdapter.initiateRefund(reference, amount);
  //   }
  // }
}
// import { Injectable, Logger } from '@nestjs/common';
// import { ConfigService } from '@nestjs/config';
// import { PaystackAdapter } from './paystack/paystack.adapter';
// import { FlutterwaveAdapter } from './flutterwave/flutterwave.adapter';
// import { BankListItem, NameEnquiryResponse, PaymentInitiatePayload, PaymentVerifyResponse } from '../../types/interfaces';

// enum PaymentGatewayEnum {
//   PAYSTACK = 'paystack',
//   FLUTTERWAVE = 'flutterwave',
// }

// @Injectable()
// export class PaymentFactory {
//   private readonly logger = new Logger(PaymentFactory.name);

//   constructor(
//     private readonly configService: ConfigService,
//     private readonly paystackAdapter: PaystackAdapter,
//     private readonly flutterwaveAdapter: FlutterwaveAdapter,
//   ) {}

//   private getProvider() {
//     const gateway = this.configService.get<string>('common.payment.gateway') || PaymentGatewayEnum.PAYSTACK;
//     switch (gateway) {
//       case PaymentGatewayEnum.FLUTTERWAVE:
//         return this.flutterwaveAdapter;
//       case PaymentGatewayEnum.PAYSTACK:
//       default:
//         return this.paystackAdapter;
//     }
//   }

//   initiatePayment(payload: PaymentInitiatePayload) {
//     return this.getProvider().initiatePayment(payload);
//   }

//   verifyPayment(reference: string): Promise<PaymentVerifyResponse> {
//     return this.getProvider().verifyPayment(reference);
//   }

//   getBankList(): Promise<BankListItem[]> {
//     return this.getProvider().getBankList();
//   }

//   nameEnquiry(account_number: string, bank_code: string): Promise<NameEnquiryResponse> {
//     return this.getProvider().nameEnquiry(account_number, bank_code);
//   }

//   initiateRefund(reference: string, amount?: number): Promise<boolean> {
//   return this.paystackAdapter.initiateRefund(reference, amount);
// }
  
// }
