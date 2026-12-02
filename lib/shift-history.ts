export type ShiftName = "Day" | "Night";

export type ShiftRecord = {
  id: string;
  work_date: string;
  shift_name: ShiftName;
  station: string;
  crew_count: number | null;
  shift_hours: number | null;
};

export type ShiftCompletion = {
  id: string;
  station_shift_id: string;
  wall_id: string;
  wall_type: string;
  lineal_feet: number;
  project_code: string | null;
  project_name: string | null;
};

export function matchesProject(wall: ShiftCompletion, query: string) {
  return [wall.project_code, wall.project_name].filter(Boolean).join(" ").toLowerCase().includes(query.trim().toLowerCase());
}

export function summarizeShift(shifts: ShiftRecord[], completions: ShiftCompletion[], project: string) {
  const byShift = new Map<string, ShiftCompletion[]>();
  for (const wall of completions) {
    const rows = byShift.get(wall.station_shift_id) ?? [];
    rows.push(wall);
    byShift.set(wall.station_shift_id, rows);
  }

  const wallTypes = new Map<string, { count: number; feet: number }>();
  const rows = shifts.flatMap((shift) => {
    const all = byShift.get(shift.id) ?? [];
    const walls = all.filter((wall) => matchesProject(wall, project));
    if (project && walls.length === 0) return [];
    let feet = 0;
    for (const wall of walls) {
      const wallFeet = Number(wall.lineal_feet);
      feet += wallFeet;
      const type = wallTypes.get(wall.wall_type) ?? { count: 0, feet: 0 };
      type.count += 1;
      type.feet += wallFeet;
      wallTypes.set(wall.wall_type, type);
    }
    const projectKeys = new Set(all.map((wall) => JSON.stringify([wall.project_code, wall.project_name])));
    const sharedLabor = Boolean(project) && (all.length !== walls.length || projectKeys.size > 1);
    const laborHours = shift.crew_count === null || shift.shift_hours === null || sharedLabor
      ? null
      : Number(shift.crew_count) * Number(shift.shift_hours);
    return [{ shift, walls, feet, laborHours, sharedLabor }];
  });

  const feet = rows.reduce((total, row) => total + row.feet, 0);
  const laborHours = rows.every((row) => row.laborHours !== null)
    ? rows.reduce((total, row) => total + (row.laborHours ?? 0), 0)
    : null;
  return {
    rows,
    feet,
    laborHours,
    count: rows.reduce((total, row) => total + row.walls.length, 0),
    wallTypes: Array.from(wallTypes.entries()).sort(([a], [b]) => a.localeCompare(b)),
  };
}
