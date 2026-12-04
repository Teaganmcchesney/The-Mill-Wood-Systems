export type SharedShiftManpower = {
  shift_date: string;
  shift_name: string;
  crew_count: number;
  shift_hours: number;
};

export type LaborScope = { date: string; shift: string | null; wallType: string };

export function laborKey(date: string, shift: string | null) {
  return date + "|" + (shift ?? "");
}

export function sharedManHours(entry: SharedShiftManpower) {
  return Number(entry.crew_count) * Number(entry.shift_hours);
}

export function allocateSharedLabor(completions: LaborScope[], shared: SharedShiftManpower[]) {
  const typesByShift = new Map<string, Set<string>>();
  const knownShiftDates = new Set<string>();
  for (const wall of completions) {
    if (wall.shift) knownShiftDates.add(wall.date);
    const key = laborKey(wall.date, wall.shift);
    const types = typesByShift.get(key) ?? new Set<string>();
    types.add(wall.wallType);
    typesByShift.set(key, types);
  }

  const hours = new Map<string, Map<string, number>>();
  for (const entry of shared) {
    const key = laborKey(entry.shift_date, knownShiftDates.has(entry.shift_date) ? entry.shift_name : null);
    const types = typesByShift.get(key);
    if (!types?.size) continue;
    const each = sharedManHours(entry) / types.size;
    const allocated = hours.get(key) ?? new Map<string, number>();
    types.forEach((type) => allocated.set(type, (allocated.get(type) ?? 0) + each));
    hours.set(key, allocated);
  }
  return hours;
}
