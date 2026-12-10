// Shared by the server and the browser: the live bid panel formats amounts as they arrive.
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
}
