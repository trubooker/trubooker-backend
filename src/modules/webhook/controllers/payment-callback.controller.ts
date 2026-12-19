import { Controller, Get, Header, Query } from '@nestjs/common';
import { Public } from '@shared/decorators/isPublic.decorator';

@Controller('payment')
export class PaymentCallbackController {
  // Flutterwave returns: ?status=successful|cancelled&tx_ref=...&transaction_id=...
  // Paystack returns:    ?reference=...&trxref=...
  @Public()
  @Get('callback')
  @Header('Content-Type', 'text/html; charset=utf-8')
  callback(@Query() q: Record<string, string>) {
    const ref = String(q.tx_ref || q.reference || '').replace(/[^\w-]/g, '');
    const status = String(q.status || '').toLowerCase();
    const failed = status === 'cancelled' || status === 'failed';

    const title = failed ? 'Payment not completed' : 'Payment received';
    const message = failed
      ? 'Your payment was cancelled or did not go through. You can close this page and try again in the TruBooker app.'
      : 'Thank you! Your booking will be confirmed in a moment. You can close this page and return to the TruBooker app.';

    return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#f6f7f9}
.card{background:#fff;max-width:420px;margin:16px;padding:32px;border-radius:12px;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 12px}p{color:#555;line-height:1.5}small{color:#999}</style></head>
<body><div class="card"><h1>${title}</h1><p>${message}</p>${ref ? `<small>Ref: ${ref}</small>` : ''}</div></body></html>`;
  }
}