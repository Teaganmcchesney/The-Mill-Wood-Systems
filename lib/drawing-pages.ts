function packageKey(url: string) {
  const { origin, pathname } = new URL(url);
  const path = origin + pathname;
  if (/\/production-\d+\.jpg$/.test(path)) return path.replace(/\/production-\d+\.jpg$/, "");
  if (/\/page-\d+-.+\.jpg$/.test(path)) return path.replace(/\/page-\d+-/, "/upload-");
  return null;
}

export function isMaterialPage(
  drawing: { page_number: number; image_url: string },
  next: { page_number: number; image_url: string },
  startsAnotherWall: boolean,
) {
  if (startsAnotherWall || next.page_number !== drawing.page_number + 1) return false;
  try {
    const source = packageKey(drawing.image_url);
    return source !== null && source === packageKey(next.image_url);
  } catch {
    return false;
  }
}
