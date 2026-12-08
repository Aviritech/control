import "server-only";
import { getMongoDb } from "../db/mongo";
import { daysAgo, fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

// Prisma on MongoDB stores each model in a collection named after the model
// (no @@map in aviri-team's schema): User, Task, DailyLog, Room.

export async function aviriTeam(url: string): Promise<ProjectData> {
  const db = await getMongoDb(url);
  const since = windowStart();
  const users = db.collection("User");
  const tasks = db.collection("Task");
  const logs = db.collection("DailyLog");
  const rooms = db.collection("Room");

  const [
    totalUsers,
    newUsers30d,
    activeUsers7d,
    streaks,
    signups,
    totalTasks,
    tasks30d,
    taskStatus,
    battle,
    totalRooms,
    sprintingRooms,
    roomList,
    roomsWithTasks,
    sprintingRoomIds,
  ] = await Promise.all([
    users.estimatedDocumentCount(),
    users.countDocuments({ createdAt: { $gte: since } }),
    users.countDocuments({ lastActive: { $gte: daysAgo(7) } }),
    users
      .aggregate<{ avg: number; best: number }>([
        { $group: { _id: null, avg: { $avg: "$currentStreak" }, best: { $max: "$longestStreak" } } },
      ])
      .toArray(),
    users
      .aggregate<{ _id: string; value: number }>([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, value: { $sum: 1 } } },
      ])
      .toArray(),
    tasks.estimatedDocumentCount(),
    tasks.countDocuments({ createdAt: { $gte: since } }),
    tasks
      .aggregate<{ _id: string; value: number }>([
        { $group: { _id: "$status", value: { $sum: 1 } } },
        { $sort: { value: -1 } },
      ])
      .toArray(),
    logs
      .aggregate<{ _id: string; value: number; minutes: number }>([
        { $match: { date: { $gte: since } } },
        { $group: { _id: "$status", value: { $sum: 1 }, minutes: { $sum: "$totalActiveMinutes" } } },
      ])
      .toArray(),
    rooms.estimatedDocumentCount(),
    rooms.countDocuments({ sprintActive: true }),
    rooms
      .find({}, { projection: { name: 1, category: 1, type: 1, isOfficial: 1, sprintActive: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    tasks.distinct("roomId", { createdAt: { $gte: since }, roomId: { $ne: null } }),
    rooms.distinct("_id", { sprintActive: true }),
  ]);
  const activeRoomIds = new Set([...roomsWithTasks, ...sprintingRoomIds].map(String));

  const roomTasks = await tasks
    .aggregate<{ _id: unknown; value: number }>([
      { $match: { roomId: { $in: roomList.map((r) => r._id) }, createdAt: { $gte: since } } },
      { $group: { _id: "$roomId", value: { $sum: 1 } } },
    ])
    .toArray();
  const tasksByRoom = new Map(roomTasks.map((r) => [String(r._id), r.value]));

  const victories = battle.find((b) => b._id === "VICTORY")?.value ?? 0;
  const defeats = battle.find((b) => b._id === "DEFEAT")?.value ?? 0;
  const focusMinutes = battle.reduce((sum, b) => sum + num(b.minutes), 0);
  const decided = victories + defeats;

  const tenantRows = roomList
    .map((r) => ({
      id: String(r._id),
      name: String(r.name ?? "Unnamed room"),
      createdAt: isoOrNull(r.createdAt),
      active: activeRoomIds.has(String(r._id)),
      detail: [String(r.type ?? "").toLowerCase(), r.category, r.isOfficial ? "official" : null, r.sprintActive ? "sprinting" : null]
        .filter(Boolean)
        .join(" · "),
      metric: tasksByRoom.get(String(r._id)) ?? 0,
    }))
    .sort((a, b) => (b.metric ?? 0) - (a.metric ?? 0));

  return {
    totalUsers,
    newUsers30d,
    usersLabel: "Users",
    tenantLabel: "Rooms",
    tenants: totalRooms,
    activeTenants: activeRoomIds.size,
    money30d: null,
    moneyAllTime: null,
    moneyLabel: null,
    kpis: [
      { label: "Active users (7d)", value: activeUsers7d },
      { label: "Average current streak", value: num(streaks[0]?.avg), format: "decimal", hint: "days" },
      { label: "Longest streak ever", value: num(streaks[0]?.best), hint: "days" },
      { label: "Tasks created (30d)", value: tasks30d },
      { label: "Tasks (all time)", value: totalTasks },
      { label: "Focus hours logged (30d)", value: Math.round(focusMinutes / 60) },
      { label: "Daily win rate (30d)", value: decided ? (victories / decided) * 100 : null, format: "percent", hint: `${victories} wins / ${defeats} losses` },
      { label: "Rooms sprinting now", value: sprintingRooms },
    ],
    signups: fillSeries(signups.map((s) => ({ day: s._id, value: s.value }))),
    money: [],
    breakdowns: [
      { title: "Tasks by status", rows: taskStatus.map((t) => ({ label: String(t._id ?? "unknown"), value: t.value })) },
      { title: "Daily logs by result (30d)", rows: battle.map((b) => ({ label: String(b._id ?? "unknown"), value: b.value })) },
    ],
    tenantRows,
    tenantMetricLabel: "Tasks (30d)",
    notes: [
      "Aviri Team handles no payments, so it has no money figures.",
      "Rooms are the 100 most recently created; a room counts as active if it had tasks created in the last 30 days or a sprint is running.",
    ],
  };
}
