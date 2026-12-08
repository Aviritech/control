// Read-only login for aviri-control on aviri-team's MongoDB.
//
// MongoDB Atlas: Database Access → Add New Database User → password auth →
// Built-in role "Only read any database", or better a custom role with
// "find" on the User, Task, DailyLog and Room collections of aviri-team's database.
// Then Network Access → allow 0.0.0.0/0 (Vercel has no fixed IPs) or your own egress IPs.
//
// Self-hosted MongoDB: run in mongosh against aviri-team's database.
// Replace the password first; don't commit it.

db.createUser({
  user: "aviri_control_ro",
  pwd: "CHANGE-ME-long-random-password",
  roles: [{ role: "read", db: db.getName() }],
});

// Connection string for AVIRI_TEAM_MONGODB_URL. It must name the same database
// as aviri-team's DATABASE_URL:
// mongodb+srv://aviri_control_ro:<password>@<cluster-host>/<database>?retryWrites=true&w=majority
