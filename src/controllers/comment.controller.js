import mongoose, { isValidObjectId } from "mongoose";
import { Comment } from "../models/comment.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Video } from "../models/video.model.js";
import { Like } from "../models/like.model.js";


const getVideoComments = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { cursor, limit = 10 } = req.query;

  const pageLimit = Number(limit) 

    if (
      !Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100
    ) {
      throw new ApiError(400, "invalid limit");
    }

  if (!mongoose.Types.ObjectId.isValid(videoId)) {
    throw new ApiError(400, "Invalid video ID");
  }

    // check if video really exist
  const video = await Video.findOne({_id:videoId, isPublished:true});

  if (!video) {
    throw new ApiError(404, "video not found");
  }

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

  const matchStage = {
    video: new mongoose.Types.ObjectId(videoId),
  };

  // Cursor filtering
  if (cursor) {
    matchStage.$or = [
      {
        createdAt: { $lt: cursorDate },
      },
      {
        createdAt: cursorDate,
        _id: { $lt: cursorId },
      },
    ];
  }

  const comments = await Comment.aggregate([
    {
      $match: matchStage,
    },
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
        from: "likes",
        let: { commentId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$comment", "$$commentId"],
              },
            },
          },
          {
            $lookup:{
              from:"users",
              localField:"likeBy",
              foreignField:"_id",
              as:"likeBy",
              pipeline:[
                {
                  $project:{
                    username:1,
                    fullname:1,
                    avatar:1
                  }
                }
              ]
            }
          },
          {
            $unwind:"$likeBy"
          },
          {
            $project: {
              likeBy: 1,
              _id: 0,
            },
          },
        ],
        as: "commentLike",
      },
    },
    {
      $addFields: {
        totalCommentLike: {
          $size: "$commentLike",
        },
        isLiked: {
          $in: [req.user._id, "$commentLike.likeBy._id"],
        },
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
    {
      $project: {
        commentLike: 0,
      },
    },
  ]);

  const hasNextPage = comments.length > pageLimit;

  const data = comments.slice(0, pageLimit);

  const lastComment = data[data.length - 1];

  const nextCursor =
    hasNextPage && lastComment
      ? Buffer.from(
          JSON.stringify({
            createdAt: lastComment.createdAt,
            _id: lastComment._id,
          })
        ).toString("base64")
      : null;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        comments: data,
        nextCursor,
        hasNextPage,
      },
      "Comments fetched successfully"
    )
  );
});

const addComment = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { content } = req.body;
  // TODO: add a comment to a video

  if (!videoId) {
    throw new ApiError(400, "video id is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "video id is invalid");
  }


   if (!content) {
    throw new ApiError(400, "content is required to add comment");
  }


  if (typeof content !== "string" || !content.trim()) {
    throw new ApiError(
      400,
      "cannot add an empty string as comment, please provide a valid comment"
    );
  }

  if (content.trim().length > 1000) {
  throw new ApiError(400, "comment must be 1-1000 characters");
  }


  // check if video really exist or not and published is true or not
  const video = await Video.findOne({_id:videoId, isPublished:true});

  if (!video) {
    throw new ApiError(
      404,
      "video you are trying to comment on, does not exist"
    );
  }

  const newComment = await Comment.create({
    content: content.trim(),
    video: videoId,
    owner: req.user._id,
  });

  await newComment.populate("owner", "username fullname avatar");

  return res
    .status(201)
    .json(new ApiResponse(201, newComment, "comment added successfully"));
});

const updateComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  const { content } = req.body;
  // TODO: update a comment

  if (!commentId) {
    throw new ApiError(400, "comment id is required");
  }

  if (!isValidObjectId(commentId)) {
    throw new ApiError(400, "comment id is invalid");
  }

  if (!content) {
    throw new ApiError(400, "content is required for updating comment");
  }

  if (typeof content !== "string" || !content.trim()) {
    throw new ApiError(
      400,
      "comment must be a non empty string"
    );
  }

  if (content.trim().length > 1000) {
  throw new ApiError(400, "comment must be 1-1000 characters");
  }


  const updatedComment = await Comment.findOneAndUpdate(
    { _id: commentId, owner: req.user._id },
    {
      $set: {
        content: content.trim(),
      },
    },
    {
      returnDocument: "after",
    }
  ).populate("owner", "username fullname avatar");

  if (!updatedComment) {
    throw new ApiError(
      404,
      "comment not found or you are not authorized to update it"
    );
  }

  return res
    .status(200)
    .json(new ApiResponse(200, updatedComment, "comment updated successfully"));
});

const deleteComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;

  if (!commentId) {
    throw new ApiError(400, "comment id is required");
  }

  if (!isValidObjectId(commentId)) {
    throw new ApiError(400, "comment id is invalid");
  }

  const session = await mongoose.startSession();

  let updatedComment;

  try {
    session.startTransaction();

    // Delete all likes associated with this comment
    await Like.deleteMany({ comment: commentId }, { session });

    // Delete the comment only if the logged-in user owns it
    updatedComment = await Comment.findOneAndDelete({
      _id: commentId,
      owner: req.user._id,
    })
      .populate("owner", "username fullname avatar")
      .session(session);

    // If comment doesn't exist or user isn't the owner, abort
    if (!updatedComment) {
      throw new ApiError(
        404,
        "comment not found or you are not authorized to delete it"
      );
    }

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return res
    .status(200)
    .json(new ApiResponse(200, updatedComment, "comment deleted successfully"));
});
export { getVideoComments, addComment, updateComment, deleteComment };
