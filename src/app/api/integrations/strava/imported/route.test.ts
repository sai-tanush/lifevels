import { describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/server/db/context";

const stravaMocks = vi.hoisted(() => ({
  getStravaImportedWorkoutIds: vi.fn(async (ids: string[]) => {
    if (ids.includes("expired")) throw new UnauthorizedError("Session expired.");
    return ids;
  }),
  findStravaDuplicates: vi.fn(async () => []),
}));

vi.mock("@/server/integrations/strava", () => stravaMocks);

import { GET } from "./route";

function request(query: string): Request {
  return new Request(`http://localhost/api/integrations/strava/imported?${query}`);
}

describe("/api/integrations/strava/imported", () => {
  it("returns the imported ids for a signed-in user", async () => {
    const response = await GET(request("workoutIds=w1,w2"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ imported: ["w1", "w2"], duplicateIds: [] });
  });

  it("returns 401 when the session cannot be resolved", async () => {
    const response = await GET(request("workoutIds=expired"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Not signed in." });
  });

  it("returns empty arrays for other failures without breaking the Strava UI", async () => {
    stravaMocks.findStravaDuplicates.mockRejectedValueOnce(new Error("db busy"));
    const response = await GET(request("workoutIds=w1"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ imported: [], duplicateIds: [] });
  });
});
