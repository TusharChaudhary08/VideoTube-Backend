import mongoose, { isValidObjectId } from "mongoose";
import { Playlist } from "../models/playlist.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Video } from "../models/video.model.js";

const createPlaylist = asyncHandler(async (req, res) => {
  const { name, description } = req.body;

  //TODO: create playlist
  if (typeof name !== "string" || !name.trim()) {
    throw new ApiError(400, "name must be a non-empty string");
  }

  if (typeof description !== "string" || !description.trim()) {
    throw new ApiError(400, "description must be a non-empty string");
  }

  if (name.trim().length > 100) {
    throw new ApiError(400, "name must be 1-100 characters");
  }

  if (description.trim().length > 500) {
    throw new ApiError(400, "description must be 1-500 characters");
  }

  const playlist = await Playlist.create({
    name: name.trim(),
    description: description.trim(),
    owner: req.user._id,
  });

  await playlist.populate("owner", "username fullname avatar");

  return res
    .status(201)
    .json(new ApiResponse(201, playlist, "playlist created successfully"));
});

// to fetch user own created playlist
const getUserPlaylists = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  //TODO: get user playlists

  if (!userId) {
    throw new ApiError(400, "user id is required");
  }

  if (!isValidObjectId(userId)) {
    throw new ApiError(400, "user id is invalid");
  }

  const fetchedplaylist = await Playlist.aggregate([
    {
      $match: {
        owner: new mongoose.Types.ObjectId(userId),
      },
    },

    {
      $lookup: {
        from: "videos",
        localField: "videos",
        foreignField: "_id",
        as: "videos",
        pipeline: [
          {
            $match: { isPublished: true },
          },
          {
            $project: {
              thumbnail: 1,
              title: 1,
              description: 1,
              duration: 1,
              views: 1,
              owner: 1,
            },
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
                    username: 1, // as channel name
                    fullname: 1,
                    avatar: 1,
                  },
                },
              ],
            },
          },

          {
            $unwind: "$owner", // This converts the owner array into a single owner object for each video.
          },
        ],
      },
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
        owner: {
          $first: "$owner",
        },
      },
    },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(200, fetchedplaylist, "playlist fetched successfully")
    );
});

// to fetch any playlist using playlistId
const getPlaylistById = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  //TODO: get playlist by id

  if (!playlistId) {
    throw new ApiError(400, "playlist id is required");
  }

  if (!isValidObjectId(playlistId)) {
    throw new ApiError(400, "playlist id is invalid");
  }

  const fetchedplaylist = await Playlist.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(playlistId),
      },
    },

    {
      $lookup: {
        from: "videos",
        localField: "videos",
        foreignField: "_id",
        as: "videos",
        pipeline: [
          {
            $match: { isPublished: true }, // only returning publishede videos
          },
          {
            $project: {
              thumbnail: 1,
              title: 1,
              description: 1,
              duration: 1,
              views: 1,
              owner: 1,
            },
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
                    username: 1, // as channel name
                    fullname: 1,
                    avatar: 1,
                  },
                },
              ],
            },
          },

          {
            $unwind: "$owner", // This converts the owner array into a single owner object for each video.
          },
        ],
      },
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
        owner: {
          $first: "$owner",
        },
      },
    },
  ]);

  if (!fetchedplaylist.length) {
    throw new ApiError(404, "Playlist not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, fetchedplaylist[0], "playlist fetched successfully")
    );
});

const addVideoToPlaylist = asyncHandler(async (req, res) => {
  const { playlistId, videoId } = req.params;

  if (!playlistId) {
    throw new ApiError(400, "playlist id is required");
  }

  if (!isValidObjectId(playlistId)) {
    throw new ApiError(400, "playlist id is invalid");
  }

  if (!videoId) {
    throw new ApiError(400, "video id is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "video id is invalid");
  }

  // check if video exist
  const video = await Video.findOne({ _id: videoId, isPublished: true });

  if (!video) {
    throw new ApiError(404, "video does not exist");
  }

  // check if playlist exist
  const playlist = await Playlist.findOne({
    _id: playlistId,
    owner: req.user._id,
  });

  if (!playlist) {
    throw new ApiError(404, "playlist not found");
  }

  const updatedPlaylist = await Playlist.findOneAndUpdate(
    {
      _id: playlistId,
      owner: req.user._id,
      videos: { $ne: videoId }, // check for duplicate video in playlist
      $expr: { $lt: [{ $size: "$videos" }, 100] }, // check for only 100 video per playlist
    },
    {
      $push: { videos: videoId },
    },
    { returnDocument: "after" }
  ).populate("owner", "username fullname avatar");

  if (!updatedPlaylist) {
    throw new ApiError(400, "video already exists or playlist limit reached");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedPlaylist,
        "video added to playlist successfully"
      )
    );
});

const removeVideoFromPlaylist = asyncHandler(async (req, res) => {
  const { playlistId, videoId } = req.params;
  // TODO: remove video from playlist

  if (!playlistId) {
    throw new ApiError(400, "playlist id is required");
  }

  if (!isValidObjectId(playlistId)) {
    throw new ApiError(400, "playlist id is invalid");
  }

  if (!videoId) {
    throw new ApiError(400, "video id is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "video id is invalid");
  }

  const updatedPlaylist = await Playlist.findOneAndUpdate(
    { _id: playlistId, owner: req.user._id },
    {
      $pull: {
        videos: videoId,
      },
    },
    { returnDocument: "after" }
  ).populate("owner", "username fullname avatar");

  if (!updatedPlaylist) {
    throw new ApiError(404, "playlist not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedPlaylist,
        "video removed from playlist successfully"
      )
    );
});

const deletePlaylist = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  // TODO: delete playlist

  if (!playlistId) {
    throw new ApiError(400, "playlist id is required");
  }

  if (!isValidObjectId(playlistId)) {
    throw new ApiError(400, "playlist id is invalid");
  }

  const deletedPlaylist = await Playlist.findOneAndDelete({
    _id: playlistId,
    owner: req.user._id,
  }).populate("owner", "username fullname");

  if (!deletedPlaylist) {
    throw new ApiError(404, "playlist not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, deletedPlaylist, "playlist deleted successfully")
    );
});

const updatePlaylist = asyncHandler(async (req, res) => {
  const { playlistId } = req.params;
  const { name, description } = req.body;
  //TODO: update playlist

  if (!playlistId) {
    throw new ApiError(400, "playlist id is required");
  }

  if (!isValidObjectId(playlistId)) {
    throw new ApiError(400, "playlist id is invalid");
  }

  if (!name && !description) {
    throw new ApiError(400, "at least provide one field to update");
  }
  if (name !== undefined && (typeof name !== "string" || !name.trim())) {
    throw new ApiError(400, "name must be a non-empty string");
  }
  

  if (description !== undefined && (typeof description !== "string" || !description.trim())) {
    throw new ApiError(400, "description must be a non-empty string");
  }

  if (name !== undefined && name.trim().length > 100) {
  throw new ApiError(400, "name must be 1-100 characters");
}

if (description !== undefined && description.trim().length > 500) {
  throw new ApiError(400, "description must be 1-500 characters");
}

  const updateFields = {};

  if (name !== undefined) {
    updateFields.name = name.trim();
  }

  if (description !== undefined) {
    updateFields.description = description.trim();
  }

  const updatedPlaylist = await Playlist.findOneAndUpdate(
    { _id: playlistId, owner: req.user._id },
    {
      $set: updateFields,
    },
    { returnDocument: "after" }
  ).populate("owner", "username fullname avatar");

  if (!updatedPlaylist) {
    throw new ApiError(404, "Playlist not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedPlaylist,
        "playlist details updated successfully"
      )
    );
});

export {
  createPlaylist,
  getUserPlaylists,
  getPlaylistById,
  addVideoToPlaylist,
  removeVideoFromPlaylist,
  deletePlaylist,
  updatePlaylist,
};
