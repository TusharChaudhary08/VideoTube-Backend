import mongoose from "mongoose";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { Like } from "../models/like.model.js";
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
  // TODO: Get all the videos uploaded by the channel

  const videos = await Video.aggregate([
    {
      $match: { owner: new mongoose.Types.ObjectId(req.user._id) },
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
  ]);

  return res
    .status(200)
    .json(new ApiResponse(200, videos, "all the videos fetched successfully"));
});

export { getChannelStats, getChannelVideos };
