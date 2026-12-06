const campusDate = new Intl.DateTimeFormat("en-LK", {
  timeZone: "Asia/Colombo",
  dateStyle: "medium",
  timeStyle: "short",
})

export function deskDateTime(value: Date | string) {
  return campusDate.format(new Date(value))
}
