/** True when the configured public app URL uses https. */
export function isHttpsAppUrl(appUrl: string | undefined = process.env.APP_URL): boolean {
  return (appUrl ?? "").trim().toLowerCase().startsWith("https://");
}
