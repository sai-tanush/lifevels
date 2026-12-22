import type { Metadata } from "next";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import {
  ensureGymSystem,
  getDailyQuest,
  getDailyTemplate,
  getDungeons,
  getGymPlayer,
  getWeekSummary,
  rankScaleFor,
} from "@/server/gamification";
import { listExercises } from "@/server/services/gym";
import { QuestBoard } from "@/components/hunter/quest-board";
import { serializeDungeonView, serializeQuestView } from "../serialize";

export const metadata: Metadata = { title: "Daily Quest" };

export default async function GymQuestPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  await ensureGymSystem(today);

  const [quest, dungeons, template, player, week, exerciseRows] = await Promise.all([
    getDailyQuest(today),
    getDungeons(today),
    getDailyTemplate(),
    getGymPlayer(),
    getWeekSummary(today),
    listExercises(),
  ]);

  return (
    <>
      <h1 className="sr-only">Daily Quest</h1>
      <QuestBoard
        today={today}
        initialQuest={quest ? serializeQuestView(quest) : null}
        dungeons={dungeons.map(serializeDungeonView)}
        template={template}
        rank={player.rank}
        rankTitle={player.title}
        rankScale={rankScaleFor(player.rank)}
        exerciseNames={exerciseRows.map((exercise) => exercise.name)}
        weekVolumeKg={week.volumeKg}
        weekSessions={week.sessions}
      />
    </>
  );
}
