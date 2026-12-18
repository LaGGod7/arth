export const markerSize = 32;

export function withinRadius<T extends { distanceMetres: number }>(items: T[], radiusKm: number) {
  return items.filter(item => item.distanceMetres <= radiusKm * 1000);
}

// Keep each group anchored to a real branch. Reproject after each zoom.
export function groupMarkers<T>(items: T[], project: (item: T) => { x: number; y: number }) {
  const groups: { x: number; y: number; items: T[] }[] = [];
  for (const item of items) {
    const { x, y } = project(item);
    const group = groups.find(anchor => Math.hypot(x - anchor.x, y - anchor.y) < markerSize);
    if (group) group.items.push(item);
    else groups.push({ x, y, items: [item] });
  }
  return groups.map(group => group.items);
}
