export type StravaActivity = {
  id: number;
  title: string;
  /** Strava's sport_type when present, otherwise type. */
  rawType: string;
  startedAt: Date;
  durationSec: number;
  distanceM: number | null;
  calories: number | null;
  avgHr: number | null;
};
