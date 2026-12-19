const labels: Record<string, string> = {
  transcript: "My request",
  projectCategory: "Project category",
  trade: "Occupation",
  age: "Age",
  gender: "Gender",
  suggestedRequestedAmount: "Requested amount (₹)",
  requestedAmount: "Requested amount (₹)",
  suggestedAnnualIncome: "Annual income (₹)",
  annualIncome: "Annual income (₹)",
  isNewVenture: "New business",
  applicantTags: "Applicant categories",
  name: "Business name",
  tradeType: "Business activity",
  city: "City",
  state: "State",
  district: "Location",
  schemeId: "Scheme",
  radius: "Radius (km)",
  confirmedOnly: "Confirmed branches only",
};

export const defaultGreeting = "Hi Arth! I'd like help finding a suitable loan scheme.";

export function contactMessage(root: ParentNode) {
  // Only designated applicant forms participate. Avoid FormData, which also
  // collects hidden action metadata, IDs and files.
  const details = new Map<string, string[]>();
  const controls = root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    "form[data-whatsapp] :is(input, select, textarea)[name]",
  );
  for (const control of controls) {
    const { name, value } = control;
    if (!Object.hasOwn(labels, name) || control.matches(":disabled") || !control.getClientRects().length) continue;
    if (!value.trim() || value === "PREFER_NOT_TO_SAY") continue;
    let display = value.trim();
    if (control instanceof HTMLInputElement) {
      if (!["text", "number", "checkbox", "search"].includes(control.type)) continue;
      if (name === "radius" && value === control.defaultValue) continue;
      if (control.type === "checkbox") {
        if (!control.checked) continue;
        display = name === "confirmedOnly" ? "Yes" : control.labels?.[0]?.textContent?.trim() || value;
      }
    } else if (control instanceof HTMLSelectElement) {
      display = control.selectedOptions[0]?.textContent?.trim() || "";
    }
    if (display) details.set(labels[name], [...(details.get(labels[name]) ?? []), display]);
  }
  const lines = Array.from(details, ([label, values]) => label + ": " + values.join(", "));
  return lines.length ? defaultGreeting + "\n\n" + lines.join("\n") : defaultGreeting;
}
