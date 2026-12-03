/**
 * The off switch for everything that costs money: reading a screenshot, the
 * model pass on pasted text, and Discover. Set PAID_FEATURES=off in the host's
 * settings and redeploy if the bill jumps. Pasted text still reads through the
 * free pattern pass. Whether a key is set is a separate question, asked by
 * hasCredentials, so an off switch is never reported as a missing key.
 */
export function paidFeaturesOff(env: Record<string, string | undefined> = process.env): boolean {
  return env.PAID_FEATURES?.trim().toLowerCase() === "off";
}
