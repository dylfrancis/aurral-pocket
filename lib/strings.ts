export function stripArticle(name: string): string {
  return name.replace(/^the\s+/i, "");
}

/** Whether two names match, ignoring case. A blank name matches nothing. */
export function sameName(left: string, right: string): boolean {
  const name = left.trim().toLowerCase();
  return !!name && name === right.trim().toLowerCase();
}
