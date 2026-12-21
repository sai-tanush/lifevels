import { StatTile } from "@/components/lifeos/stat-tile";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getDailyPageData } from "@/server/services/daily";
import { getGymDashboard } from "@/server/services/gym";
import { getMonthSummary } from "@/server/services/finance";

export async function DashboardStats({ hunterEnabled = true }: { hunterEnabled?: boolean }) {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const month = today.slice(0, 7);
  const [daily, gym, finance] = await Promise.all([
    getDailyPageData(today),
    hunterEnabled ? getGymDashboard() : Promise.resolve(null),
    getMonthSummary(month),
  ]);

  const tasks = daily.tasks.filter((task) => task.status !== "cancelled");
  const tasksDone = tasks.filter((task) => task.status === "done").length;
  const habitsTotal = daily.habits.length;
  const habitsDone = daily.habits.filter(({ log }) => (log?.value ?? 0) > 0).length;

  return (
    <div
      className={cn(
        "mb-8 grid grid-cols-2 gap-x-6 gap-y-6 md:mb-12 @2xl:gap-x-8",
        hunterEnabled ? "@2xl:grid-cols-4" : "@2xl:grid-cols-3",
      )}
    >
      <StatTile
        label="Today's tasks"
        value={`${tasksDone} / ${tasks.length}`}
        hint={
          tasks.length === 0
            ? "Nothing due today"
            : tasksDone === tasks.length
              ? "All done"
              : `${tasks.length - tasksDone} open`
        }
      />
      <StatTile
        label="Habits"
        value={`${habitsDone} / ${habitsTotal}`}
        hint={
          habitsTotal === 0
            ? "No daily habits"
            : habitsDone === habitsTotal
              ? "All checked in"
              : `${habitsTotal - habitsDone} left today`
        }
      />
      {gym ? (
        <StatTile
          label="Gym level"
          value={`Lv ${gym.player.level}`}
          delta={`Rank ${gym.player.rank}`}
          hint={gym.player.title}
        />
      ) : null}
      <StatTile
        label="Net saved"
        value={formatINR(finance.net)}
        hint={finance.txCount === 0 ? "No transactions this month" : "This month"}
      />
    </div>
  );
}
