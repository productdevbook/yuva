export function changesOf<T extends object>(next: T, from: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(from[k as keyof T]))
  ) as Partial<T>
}
