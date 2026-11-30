import cron from "node-cron";
import { User } from "../models/user.model.js";

const deleteOldWatchHistory = async () => {
  try {
    const thirtyDaysAgo = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000
    );

    const result = await User.updateMany(
      {},
      {
        $pull: {
          watchHistory: {
            watchedAt: { $lt: thirtyDaysAgo },
          },
        },
      }
    );

    console.log(
      `Watch history cleanup completed. Modified users: ${result.modifiedCount}`
    );
  } catch (error) {
    console.error("Watch history cleanup failed:", error);
  }
};

// Run every day at midnight
cron.schedule(
  "0 0 * * *",
  deleteOldWatchHistory,
  {
    timezone: "Asia/Kolkata",
  }
);

export default deleteOldWatchHistory;