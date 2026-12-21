/*
 * Synthetic fixtures for the CAS parser tests.
 * Everything here is invented: fund names, AMCs, folios, PANs, units, NAVs
 * and transactions do not belong to any real person or scheme. They only
 * mimic the layout of detailed CAMS and KFintech statements.
 */

export const SYNTHETIC_CAMS_CAS_TEXT = `Bluebird Mutual Fund
Consolidated Account Statement as on 31-Jan-2025
Investor Name: Synthetic Investor
Email Id: synthetic.investor@example.test
Mobile: 9000000001
PAN: SYNTH0001A
KYC Status: OK
Folio No: 90001234 / 57
Branch: Online
Bluebird Focused Equity Fund - Direct Plan - Growth
ISIN: INF000A01001
AMFI: 100101
Opening Unit Balance: 100.000
Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance
05-Apr-2024 SIP Purchase 5,000.00 25.123 199.02 125.123
10-May-2024 SIP Purchase 5,000.00 24.500 204.08 149.623
20-Jun-2024 Redemption 2,000.00 9.000 222.22 140.623
01-Aug-2024 Switch Out - To Bluebird Liquid Fund 1,500.00 6.500 230.77 134.123
01-Sep-2024 Switch In - From Bluebird Liquid Fund 1,000.00 4.200 238.10 138.323
Closing Unit Balance: 138.323
NAV as on 31-Jan-2025: Rs. 245.6000
Market Value: Rs. 33,972.13
Bluebird Liquid Fund - Direct Plan - Growth
ISIN: INF000A01002
AMFI: 100102
Opening Unit Balance: 0.000
Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance
15-Jul-2024 Purchase 10,000.00 500.000 20.00 500.000
Closing Unit Balance: 500.000
NAV as on 31-Jan-2025: Rs. 21.2500
Market Value: Rs. 10,625.00`;

export const SYNTHETIC_KFINTECH_CAS_TEXT = `KFintech Private Limited
Consolidated Account Statement
Statement Date: 28-Feb-2025
Investor Name: Synthetic Investor
Email Id: synthetic.investor@example.test
Mobile: 9000000002
PAN: SYNTH0002B
KYC Status: Verified
Crescent Mutual Fund
Folio No: 77004567 / 11
Crescent Mid Cap Fund - Regular Plan - Growth
ISIN: INF000B02001
AMFI Code: 200201
Date Transaction Amount (Rs) Units Price (Rs) Balance Units
10-Jan-2025 SIP Purchase 2,500.00 12.345 202.50 12.345
10-Feb-2025 SIP Purchase 2,500.00 11.800 211.86 24.145
18-Feb-2025 Switch Out - To Crescent Short Term Fund 1,000.00 4.700 212.77 19.445
Closing Balance: 19.445 Units NAV as on 28-Feb-2025: Rs. 215.6000 Value: Rs. 4,192.35
Crescent Short Term Fund - Direct Plan - Growth
ISIN: INF000B02002
AMFI Code: 200202
Date Transaction Amount (Rs) Units Price (Rs) Balance Units
18-Feb-2025 Switch In - From Crescent Mid Cap Fund 1,000.00 50.000 20.00 50.000
Closing Balance: 50.000 Units NAV as on 28-Feb-2025: Rs. 20.5000 Value: Rs. 1,025.00`;

export const SYNTHETIC_AMFI_NAV_TEXT = `Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date
100101;INF000A01001;INF000A01001;Bluebird Focused Equity Fund - Direct Plan - Growth;245.6000;20-Feb-2025
100101;INF000A01001;INF000A01001;Bluebird Focused Equity Fund - Direct Plan - Growth;246.7500;21-Feb-2025
100102;INF000A01002;INF000A01002;Bluebird Liquid Fund - Direct Plan - Growth;21.4000;21-Feb-2025
200201;INF000B02001;INF000B02001;Crescent Mid Cap Fund - Regular Plan - Growth;216.2500;21-Feb-2025
900999;INF000Z09009;INF000Z09009;Synthetic Unrelated Fund - Growth;10.0000;21-Feb-2025`;
