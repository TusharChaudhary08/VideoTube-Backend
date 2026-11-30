import mongoose, { isValidObjectId } from "mongoose";
import { User } from "../models/user.model.js";
import { Subscription } from "../models/subscription.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const toggleSubscription = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  // TODO: toggle subscription

  if (!channelId) {
    throw new ApiError(400, "channel id is required");
  }

  if (!isValidObjectId(channelId)) {
    throw new ApiError(400, "channel id is invalid");
  }
  // check if channel exist or not
  const channel = await User.findById(channelId);

  if (!channel) {
    throw new ApiError(404, "channel does not exist");
  }

  // check for a subscriber cant subscribe his own channel

  // We use .equals() because req.user._id is a MongoDB ObjectId instance.
  // The ObjectId class (provided by BSON/Mongoose) has an .equals() method
  // to compare ObjectId values. JavaScript's === compares object references,
  // so it won't reliably compare an ObjectId with a string channelId.
  if (req.user._id.equals(channelId)) {
    throw new ApiError(400, "user cant subscribe his own channel");
  }

  let result;
  let message;
  // if already subscribed delete the document
  const deletedSubscription = await Subscription.findOneAndDelete({
    channel: channelId,
    subscriber: req.user._id,
  })
    .populate("channel", "username fullname avatar")
    .populate("subscriber", "username fullname avatar");

  // if not make new document
  if (!deletedSubscription) {
    const newSubscriber = await Subscription.create({
      channel: channelId,
      subscriber: req.user._id,
    });

    await newSubscriber.populate([
      { path: "channel", select: "username fullname avatar" },
      { path: "subscriber", select: "username fullname avatar" },
    ]);

    result = newSubscriber;
    message = "channel subscribed successfully";
  } else {
    result = deletedSubscription;
    message = "channel unsubscribed successfully";
  }

  return res.status(200).json(new ApiResponse(200, result, message));
});

// controller to return subscriber list of a channel
const getUserChannelSubscribers = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  const { cursor, limit = 10 } = req.query;

  const pageLimit = Number(limit);

  if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
    throw new ApiError(400, "invalid limit");
  }

  if (!channelId) {
    throw new ApiError(400, "channel id is required");
  }

  if (!isValidObjectId(channelId)) {
    throw new ApiError(400, "channel id is invalid");
  }

  // check whos requesting the subscriber list, only channel owner can get their subscriber list

  if (!req.user._id.equals(channelId)) {
    throw new ApiError(
      403,
      "only the channel owner can view their subscriber's list"
    );
  }

  // check channel exist or not

  const channel = await User.findById(channelId);

  if (!channel) {
    throw new ApiError(404, "channel does not exists");
  }

  // pagination
  let cursorDate;
  let cursorId;

  // Decode cursor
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

  const subscriberList = await Subscription.aggregate([
    {
      $match: {
        channel: new mongoose.Types.ObjectId(channelId),
      },
    },

    {
      $facet: {
        subscribers: [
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
              // lookup process each document one by one
              from: "users",
              localField: "subscriber",
              foreignField: "_id",
              as: "subscriber",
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
            $unwind: "$subscriber",
          },

          {
            $project: {
              _id: 1,
              createdAt: 1,
              subscriberId: "$subscriber._id",
              username: "$subscriber.username",
              fullname: "$subscriber.fullname",
              avatar: "$subscriber.avatar",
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
        subscribers: 1,
        totalCount: {
          $ifNull: [{ $arrayElemAt: ["$totalCount.count", 0] }, 0],
        },
      },
    },
  ]);

  const hasNextPage = subscriberList[0].subscribers.length > pageLimit;

  const data = subscriberList[0].subscribers.slice(0, pageLimit);

  const lastSubscriber = data[data.length - 1];

  const nextCursor =
    hasNextPage && lastSubscriber
      ? Buffer.from(
          JSON.stringify({
            createdAt: lastSubscriber.createdAt,
            _id: lastSubscriber._id,
          })
        ).toString("base64")
      : null;

  // Remove internal pagination fields from response
  const subscribers = data.map(
    ({ _id, createdAt, ...subscriber }) => subscriber
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        subscribers,
        totalCount: subscriberList[0].totalCount,
        nextCursor,
        hasNextPage,
      },
      "channel subscriber's list fetched successfully"
    )
  );
});

// controller to return channel list to which user has subscribed
const getSubscribedChannels = asyncHandler(async (req, res) => {
  const { subscriberId } = req.params;
  const { cursor, limit = 10 } = req.query;

  const pageLimit = Number(limit);

  if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
    throw new ApiError(400, "invalid limit");
  }

  if (!subscriberId) {
    throw new ApiError(400, "subscriber id is required");
  }

  if (!isValidObjectId(subscriberId)) {
    throw new ApiError(400, "subscriber id is invalid");
  }

  // check whos requesting the channel list, User can only see their own subscribed channel list, not others

  if (!req.user._id.equals(subscriberId)) {
    throw new ApiError(403, "you can only view your own subscribed channels");
  }

  // check subcriber exist or not

  const subscriber = await User.findById(subscriberId);

  if (!subscriber) {
    throw new ApiError(404, "subscriber does not exists");
  }

  // pagination
  let cursorDate;
  let cursorId;

  // Decode cursor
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

  const channelList = await Subscription.aggregate([
    {
      $match: {
        subscriber: new mongoose.Types.ObjectId(subscriberId),
      },
    },

    {
      $facet: {
        channels: [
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
              // lookup process each document one by one
              from: "users",
              localField: "channel",
              foreignField: "_id",
              as: "channel",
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
            $unwind: "$channel",
          },

          {
            $project: {
              _id: 1,
              createdAt: 1,
              channelId: "$channel._id",
              username: "$channel.username",
              fullname: "$channel.fullname",
              avatar: "$channel.avatar",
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
        channels: 1,
        totalCount: {
          $ifNull: [{ $arrayElemAt: ["$totalCount.count", 0] }, 0],
        },
      },
    },
  ]);

  const hasNextPage = channelList[0].channels.length > pageLimit;

  const data = channelList[0].channels.slice(0, pageLimit);

  const lastChannel = data[data.length - 1];

  const nextCursor =
    hasNextPage && lastChannel
      ? Buffer.from(
          JSON.stringify({
            createdAt: lastChannel.createdAt,
            _id: lastChannel._id,
          })
        ).toString("base64")
      : null;

  // Remove internal pagination fields from response
  const channels = data.map(({ _id, createdAt, ...channel }) => channel);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        channels,
        totalCount: channelList[0].totalCount,
        nextCursor,
        hasNextPage,
      },
      "Subscribed channel list fetched successfully"
    )
  );
});

export { toggleSubscription, getUserChannelSubscribers, getSubscribedChannels };
