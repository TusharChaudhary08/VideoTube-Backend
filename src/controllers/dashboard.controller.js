import mongoose from "mongoose";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const getChannelStats = asyncHandler(async (req, res) => {
  // TODO: Get the channel stats like total video views, total subscribers, total videos, total likes etc.

  const [video, subscribers, likes] = await Promise.all([
    // videoStats
    Video.aggregate([
      {
        $match: {
          owner: new mongoose.Types.ObjectId(req.user._id),
        },
      },
      {
        $group: {
          _id: null,
          totalVideos: { $sum: 1 },
          totalViews: { $sum: "$views" },
        },
      },
      {
        $project: {
          _id: 0,
          totalVideos: 1,
          totalViews: 1,
        },
      },
    ]),

    // subscriberStats

    Subscription.aggregate([
      {
        $match: {
          channel: new mongoose.Types.ObjectId(req.user._id),
        },
      },
      {
        $group: {
          _id: null,
          totalSubscribers: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          totalSubscribers: 1,
        },
      },
    ]),
    // total Likes
    Video.aggregate([
      {
        $match: { owner: new mongoose.Types.ObjectId(req.user._id) },
      },
      {
        $lookup: {
          from: "likes",
          localField: "_id",
          foreignField: "video",
          as: "videoLikes",
        },
      },
      {
        $unwind: "$videoLikes",
      },
      {
        $group: {
          _id: null,
          totalLikes: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          totalLikes: 1,
        },
      },
    ]),
  ]);

  const videoStats = video[0] || {
    totalVideos: 0,
    totalViews: 0,
  };

  const subscriberStats = subscribers[0] || {
    totalSubscribers: 0,
  };

  const likeStats = likes[0] || {
    totalLikes: 0,
  };

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { videoStats, subscriberStats, likeStats },
        "all the stats fetched successfully"
      )
    );
});


const getChannelVideos = asyncHandler(async (req, res) => {
  // Get query parameters
  const { cursor, limit = 10 } = req.query;

  const pageLimit = Number(limit);

  if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
    throw new ApiError(400, "invalid limit");
  }

  // Decode cursor
  let cursorDate;
  let cursorId;

  if (cursor) {
    try {
      const decodedCursor = JSON.parse(
        Buffer.from(cursor, "base64").toString("utf-8")
      );

      if (
        !decodedCursor.createdAt ||
        !mongoose.Types.ObjectId.isValid(decodedCursor._id) ||
        isNaN(new Date(decodedCursor.createdAt).getTime())
      ) {
        throw new Error("Invalid cursor");
      }

      cursorDate = new Date(decodedCursor.createdAt);
      cursorId = new mongoose.Types.ObjectId(decodedCursor._id);
    } catch {
      throw new ApiError(400, "Invalid pagination cursor");
    }
  }

  const matchStage = {};

  if (cursor) {
    matchStage.$or = [
      { createdAt: { $lt: cursorDate } },
      {
        createdAt: cursorDate,
        _id: { $lt: cursorId },
      },
    ];
  }

  const videos = await Video.aggregate([
    {
      $match: {
        owner: new mongoose.Types.ObjectId(req.user._id),
      },
    },

    {
      $facet: {
        videos: [
          // Cursor filtering
          ...(cursor ? [{ $match: matchStage }] : []),

          {
            $sort: {
              createdAt: -1,
              _id: -1,
            },
          },

          {
            $limit: pageLimit + 1,
          },

          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [
                {
                  $project: {
                    username: 1,
                    fullname: 1,
                    avatar: 1,
                  },
                },
              ],
            },
          },

          {
            $addFields: {
              owner: { $first: "$owner" },
            },
          },
        ],

        totalCount: [
          {
            $count: "count",
          },
        ],
      },
    },

    {
      $project: {
        videos: 1,
        totalCount: {
          $ifNull: [
            { $arrayElemAt: ["$totalCount.count", 0] },
            0,
          ],
        },
      },
    },
  ]);

  // Check next page
  const hasNextPage = videos[0].videos.length > pageLimit;

  const data = videos[0].videos.slice(0, pageLimit);

  const lastVideo = data[data.length - 1];

  const nextCursor =
    hasNextPage && lastVideo
      ? Buffer.from(
          JSON.stringify({
            createdAt: lastVideo.createdAt,
            _id: lastVideo._id,
          })
        ).toString("base64")
      : null;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos: data,
        totalCount: videos[0].totalCount,
        nextCursor,
        hasNextPage,
      },
      "Channel videos fetched successfully"
    )
  );
});


export { getChannelStats, getChannelVideos };
