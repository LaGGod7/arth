export const hubliBranch = "Arth Demo Bank — Hubli Branch";

// Restrict to the search centre, independent of the directory's expanded radius.
export function inHubli(latitude: number, longitude: number, radiusKm: number) {
  if (![latitude, longitude, radiusKm].every(Number.isFinite) || radiusKm < 1) return false;
  const north = (latitude - 15.3518378) * 111.2;
  const east = (longitude - 75.1379848) * 107.2;
  return Math.hypot(north, east) <= Math.min(radiusKm, 8);
}
