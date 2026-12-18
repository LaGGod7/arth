import { expect, it } from "vitest";
import { readFields, reviewedFields } from "@/lib/certificate-fields";

it("extracts Indian currency and expiry without treating certificate numbers as income", () => {
  const fields = readFields("Certificate No: 3721\nName: Test Holder\nAnnual Income: Rs. 1,80,000/-\nValid until: 31/03/2028", "income");
  expect(fields).toEqual({ name: "Test Holder", value: "180000", expiry: "2028-03-31" });
  expect(reviewedFields("income", fields)).toMatchObject({
    income_verified: false, extracted_fields: { annual_income: 180000, category: null },
  });
});

it.each(["Category: OBC", "ಜಾತಿ: OBC", "जाति: OBC"])("only reads explicit category labels (%s)", line => {
  const fields = readFields("Name: Example\n" + line + "\nAnnual income: 12345", "caste");
  expect(fields.value).toBe("OBC");
  expect(reviewedFields("caste", fields)?.extracted_fields.annual_income).toBeNull();
});

it("leaves ambiguous or absent fields for manual review", () => {
  expect(readFields("CASTE CERTIFICATE\nName of father: Test", "caste")).toMatchObject({ name: "", value: "" });
  expect(readFields("ವಾರ್ಷಿಕ ಆದಾಯ: ೧,೮೦,೦೦೦", "income").value).toBe("180000");
  expect(readFields("Name: Test\nCertificate number: 1234", "income").value).toBe("");
  expect(readFields("Name: Test\nValid till: 31/02/2027", "caste")).toMatchObject({ value: "", expiry: "" });
});

it.each(["-1", "", "1e9", "0.001", "1000000000000"])("rejects invalid income %s", value => {
  expect(reviewedFields("income", { name: "Sample", value, expiry: "" })).toBeNull();
});
