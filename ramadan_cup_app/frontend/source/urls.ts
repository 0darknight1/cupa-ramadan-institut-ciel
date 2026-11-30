/** The PHP template supplies only the public base path, never a secret. */
export function appBase(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="app-base"]')?.content.replace(/\/$/,'') ?? '';
}
export function siteUrl(path: string): string {
  if(!path.startsWith('/')||path.startsWith('//'))return path;
  const base=appBase();
  return base&&(path===base||path.startsWith(base+'/'))?path:base+path;
}
