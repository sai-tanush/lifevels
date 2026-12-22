import type { AlertEmailInput } from "./types";

function alert(
  input: Omit<AlertEmailInput, "receivedAt"> & { receivedAt?: string },
): AlertEmailInput {
  return {
    ...input,
    receivedAt: new Date(input.receivedAt ?? "2026-12-01T05:30:00Z"),
  };
}

/** Invented alert samples for tests. They are not copied from real emails. */
export const HDFC_UPI_ALERT = alert({
  messageId: "fixture-hdfc-upi",
  from: "alerts@hdfcbank.net",
  subject: "Alert: Rs.450.00 debited from your HDFC Bank A/c XX4321",
  body: "Dear Customer, Rs.450.00 is debited from your account XX4321 on 01-12-26. UPI/P2M/123456789012/SYNTHETIC CAFE/syntheticcafe@icici. Available Balance: Rs.12,345.67.",
});

export const HDFC_CARD_ALERT = alert({
  messageId: "fixture-hdfc-card",
  from: "alerts@hdfcbank.bank.in",
  subject: "Alert: Rs 1,299.00 spent on your HDFC Bank Credit Card XX5678",
  body: "Dear Customer, Rs 1,299.00 has been spent on your HDFC Bank Credit Card ending 5678 at SYNTHETIC STORE on 02-Dec-2026. Authorization Code: AUTH123456.",
  receivedAt: "2026-12-02T05:30:00Z",
});

export const HDFC_CARD_BILL_ALERT = alert({
  messageId: "fixture-hdfc-card-bill",
  from: "alerts@hdfcbank.net",
  subject: "Alert: Rs.5,000.00 debited from your HDFC Bank A/c XX4321",
  body: "Dear Customer, Rs.5,000.00 is debited from your account XX4321 on 09-12-2026. UPI/CREDIT CARD PAYMENT/cardpay@axis/9988776655. Ref 9988776655.",
  receivedAt: "2026-12-09T05:30:00Z",
});

export const SBI_ALERT = alert({
  messageId: "fixture-sbi-upi",
  from: "sbiatm@sbi.co.in",
  subject: "SBI Alert: A/c XX4321 debited by Rs.875.50",
  body: "Dear Customer, Your A/c XX4321 has been debited by Rs.875.50 on 03-Dec-26. UPI/SYNTHETIC MARKET/syntheticmarket@ybl/123456789012. Ref No 123456789012.",
  receivedAt: "2026-12-03T05:30:00Z",
});

export const SBI_CARD_ALERT = alert({
  messageId: "fixture-sbi-card",
  from: "donotreply@sbi.co.in",
  subject: "SBI Card alert: Rs 2,100.00 spent on card ending 7654",
  body: "Dear Customer, Your SBI Card ending 7654 has been used for Rs. 2,100.00 at SYNTHETIC BOOKS on 04-Dec-2026. Ref: SBICARD7788.",
  receivedAt: "2026-12-04T05:30:00Z",
});

export const ICICI_CARD_ALERT = alert({
  messageId: "fixture-icici-card",
  from: "credit_cards@icicibank.com",
  subject: "ICICI Bank Credit Card Alert: Rs. 1,200.00 spent",
  body: "Dear Customer, Your ICICI Bank Credit Card XX5678 has been used for a purchase of Rs. 1,200.00 at SYNTHETIC ELECTRONICS on 05-Dec-2026. Ref No: ICICI123456.",
  receivedAt: "2026-12-05T05:30:00Z",
});

export const AXIS_ALERT = alert({
  messageId: "fixture-axis-upi",
  from: "alerts@axisbank.com",
  subject: "Axis Bank Alert: INR 750.00 debited from A/c XX8899",
  body: "Dear Customer, Your A/c XX8899 has been debited with INR 750.00 on 06-12-2026 10:24:15 by UPI/123456789/synthetic.merchant@axisbank. Ref: AXIS998877.",
  receivedAt: "2026-12-06T05:30:00Z",
});

export const KOTAK_ALERT = alert({
  messageId: "fixture-kotak-upi",
  from: "alerts@kotak.com",
  subject: "Kotak Bank Alert: Rs. 320.00 debited from your account XX2468",
  body: "Dear Customer, Rs.320.00 debited from your Kotak Bank account XX2468 on 07-Dec-2026. UPI-ref 776655443322 - syntheticmerchant@ybl. Available Balance Rs.5,000.00.",
  receivedAt: "2026-12-07T05:30:00Z",
});

export const GENERIC_ALERT = alert({
  messageId: "fixture-generic",
  from: "alerts@examplebank.test",
  subject: "Alert: Rs. 99.00 debited from a/c XX3456",
  body: "Dear Customer, Rs. 99.00 debited from a/c XX3456 on 08-12-2026 for UPI payment to synthetic shop. Ref 12345678.",
  receivedAt: "2026-12-08T05:30:00Z",
});

export const UNREADABLE_ALERT = alert({
  messageId: "fixture-unreadable",
  from: "alerts@examplebank.test",
  subject: "Transaction alert from your bank",
  body: "A transaction was debited from your account. Open the app for details.",
  receivedAt: "2026-12-10T05:30:00Z",
});

export const INVENTED_ALERTS = [
  HDFC_UPI_ALERT,
  HDFC_CARD_ALERT,
  SBI_ALERT,
  SBI_CARD_ALERT,
  ICICI_CARD_ALERT,
  AXIS_ALERT,
  KOTAK_ALERT,
  GENERIC_ALERT,
];
