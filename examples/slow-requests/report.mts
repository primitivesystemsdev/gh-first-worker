export function slowRequests(times: number[]) {
  const slow = times.flatMap((ms, i) => ms > 200 ? [`${i + 1},${ms}`] : [])
  return ["request,ms", ...slow, ""].join("\n")
}
