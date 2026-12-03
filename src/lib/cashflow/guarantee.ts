/**
 * CGTMSE (Credit Guarantee Fund Trust for Micro and Small Enterprises) is a guarantee given to the LENDER
 * for collateral-free loans. It is not a loan and the borrower does not receive money from it.
 * Source: https://www.cgtmse.in (ceiling raised to Rs 10 crore). Cover percentages differ by borrower
 * category and loan size and the lender must be a member institution, so we show a range and send the owner
 * to confirm with the lender instead of promising a figure.
 */

export const CGTMSE_SOURCE_URL = "https://www.cgtmse.in";
export const CGTMSE_MAX_FACILITY = 100_000_000; // Rs 10 crore

export interface GuaranteeSupport {
  applicable: boolean;
  summary: string;
  coverRangePercent: [number, number] | null;
  sourceUrl: string;
}

export function describeGuaranteeSupport(input: { requestedAmount: number; collateralFree: boolean }): GuaranteeSupport {
  const sourceUrl = CGTMSE_SOURCE_URL;
  if (!Number.isFinite(input.requestedAmount) || input.requestedAmount <= 0) {
    return { applicable: false, summary: "Enter a loan amount to check guarantee support.", coverRangePercent: null, sourceUrl };
  }
  if (input.requestedAmount > CGTMSE_MAX_FACILITY) {
    return { applicable: false, summary: "This amount is above the CGTMSE ceiling of Rs 10 crore.", coverRangePercent: null, sourceUrl };
  }
  if (!input.collateralFree) {
    return {
      applicable: false,
      summary: "CGTMSE supports collateral-free loans. A loan secured by collateral does not need it.",
      coverRangePercent: null,
      sourceUrl,
    };
  }
  return {
    applicable: true,
    summary:
      "A bank that is a CGTMSE member can ask for a guarantee on a collateral-free loan this size. It protects the bank, not you, and it is why a bank may agree without asking for security. Cover is roughly 75 to 90 percent depending on who owns the business and the loan size. Confirm with your lender.",
    coverRangePercent: [75, 90],
    sourceUrl,
  };
}
