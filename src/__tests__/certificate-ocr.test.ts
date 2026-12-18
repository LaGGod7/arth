import { expect, it } from "vitest";
import { readFields, reviewedFields, selectedField } from "@/lib/certificate-fields";

it.each([" ", "\n"])("reads the Assam e-District narrative across OCR line breaks (%j)", separator => {
  const text = [
    "ANNUAL INCOME CERTIFICATE", "RELATIVE EXAMPLE / HOLDER SAMPLE", "PENSION Rs. 12345",
    "This is to certify that", "HOLDER SAMPLE son/ daughter/", "wife of RELATIVE EXAMPLE",
    "Village / Town EXAMPLE whose total annual", "income from PENSION is Rs.",
    "12345(Rupees Twelve Thousand Three Hundred Forty Five) only.",
    "This certificate is valid for one year from the date of issue", "Date: 05-10-2021",
  ].join(separator);
  expect(readFields(text, "income")).toEqual({ name: "HOLDER SAMPLE", value: "12345", expiry: "" });
});

it("allows selected values to fill fields without copying the transcript", () => {
  expect(selectedField("SAMPLE\nNAME", "name", "income")).toBe("SAMPLE NAME");
  expect(selectedField("Rs. 1,23,456/-", "value", "income")).toBe("123456");
  expect(selectedField("OBC", "value", "caste")).toBe("OBC");
  expect(selectedField("1234 5678", "value", "income")).toBe("");
  expect(selectedField("31/03/2028", "expiry", "income")).toBe("2028-03-31");
});

it("reads a Kannada certificate with the holder on a separate line", () => {
  const text = "1. ಅರ್ಜಿದಾರರ ಹೆಸರು:\nಶ್ರೀ ರವಿ ಕುಮಾರ್ ಬಿನ್ ರಾಮ\nವಾರ್ಷಿಕ ಆದಾಯ: ರೂ. ೬,೦೦೦.೦೦\nಮಾನ್ಯತೆ: 31/03/2028";
  expect(readFields(text, "income")).toEqual({ name: "ರವಿ ಕುಮಾರ್", value: "6000.00", expiry: "2028-03-31" });
});

it("extracts the Hindi applicant separately from the parent", () => {
  const text = "प्रमाणित किया जाता है कि श्री रवि कुमार पुत्र राम निवासी दिल्ली\nवार्षिक आय: ₹ ६,०००\n३१.०३.२०२८ तक वैध";
  expect(readFields(text, "income")).toEqual({ name: "रवि कुमार", value: "6000", expiry: "2028-03-31" });
});

it("supports multilingual category labels and does not use an issue date as expiry", () => {
  expect(readFields("आवेदक का नाम: सीमा\nजाति का नाम: OBC\nजारी दिनांक: 14/05/2025", "caste"))
    .toEqual({ name: "सीमा", value: "OBC", expiry: "" });
  expect(readFields("ಹೆಸರು: ರವಿ\nಪ್ರವರ್ಗ:\n2A\nಮಾನ್ಯತೆ: 31/03/0008", "caste"))
    .toEqual({ name: "ರವಿ", value: "2A", expiry: "" });
});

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
