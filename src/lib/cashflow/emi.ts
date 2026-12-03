/** Plain EMI maths for any rate. The scheme-specific rules in finance.ts stay separate. */

export function monthlyEmi(principal: number, annualRatePercent: number, months: number): number {
  if (!(principal > 0) || !Number.isInteger(months) || months <= 0 || annualRatePercent < 0) {
    throw new RangeError("principal, months and rate must be valid and positive");
  }
  const r = annualRatePercent / 12 / 100;
  if (r === 0) return principal / months;
  const factor = Math.pow(1 + r, months);
  return (principal * r * factor) / (factor - 1);
}

/** The largest loan whose EMI stays at or below `emi`. */
export function maxPrincipalForEmi(emi: number, annualRatePercent: number, months: number): number {
  if (!(emi > 0) || !Number.isInteger(months) || months <= 0 || annualRatePercent < 0) return 0;
  const r = annualRatePercent / 12 / 100;
  if (r === 0) return emi * months;
  return (emi * (1 - Math.pow(1 + r, -months))) / r;
}
