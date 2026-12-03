import { z } from "zod";

/**
 * "Is this a brand-new business?" from a form: "yes" is true, "no" is false, anything else (blank, missing,
 * unexpected text) is null, meaning not answered. It is never guessed, so a scheme that needs a new venture
 * shows "information missing" instead of a wrong pass or fail.
 */
export const newVentureSchema = z.preprocess((value) => (value === "yes" ? true : value === "no" ? false : null), z.boolean().nullable());

/** The matching select value for a stored answer. */
export function newVentureFormValue(value: boolean | null | undefined): "yes" | "no" | "" {
  return value === true ? "yes" : value === false ? "no" : "";
}
