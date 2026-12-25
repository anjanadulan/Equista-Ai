/** Outside ui.tsx, because server components call this and ui.tsx is client code. */
export function reportPhotoSrc({ reportId, revision }: { reportId: string; revision: number }) {
  return "/api/reports/" + encodeURIComponent(reportId) + "/photo?revision=" + revision
}
