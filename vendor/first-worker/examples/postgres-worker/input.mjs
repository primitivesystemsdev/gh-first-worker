// Apply the same check at the HTTP boundary and on the worker.
export function isReportInput(input) {
  return typeof input === "object" && input !== null &&
    Object.hasOwn(input, "month") && "month" in input && Object.keys(input).length === 1 &&
    typeof input.month === "string" && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(input.month);
}
