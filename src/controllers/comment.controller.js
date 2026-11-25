import mongoose, { isValidObjectId } from "mongoose";
import { Comment } from "../models/comment.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Video } from "../models/video.model.js";

const getVideoComments = asyncHandler(async (req, res) => {
  //TODO: get all comments for a video
  const { videoId } = req.params;
  const { page = 1, limit = 10 } = req.query;
  const pageNumber = Number(page);
  const limitNumber = Math.min(Number(limit), 100); // max limit 100

  if (
    pageNumber < 1 ||
    limitNumber < 1 ||
    !Number.isInteger(pageNumber) ||
    !Number.isInteger(limitNumber)
  ) {
    throw new ApiError(400, "invalid page or limit");
  }

  const skip = (pageNumber - 1) * limitNumber;

  if (!videoId) {
    throw new ApiError(400, "video id is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "video id is invalid");
  }

  const fetchedComments = await Comment.find({ video: videoId })
    .populate("owner", "username fullname avatar")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limitNumber);

  // total comments
  const totalComments = await Comment.countDocuments({ video: videoId });

  // pagination detail
  const totalPages = Math.ceil(totalComments / limitNumber);
  const hasNextPage = pageNumber < totalPages;
  const hasPrevPage = pageNumber > 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        comments: fetchedComments,
        pagination: {
          totalComments,
          totalPages,
          currentPage: pageNumber,
          hasNextPage,
          hasPrevPage,
        },
      },

      "comments fetched successfully"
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

  // check if video really exixt or not
  const video = await Video.findById(videoId);

  if (!video) {
    throw new ApiError(
      404,
      "video you are trying to comment on, does not exist"
    );
  }

   if(!content){
    throw new ApiError(400, "content is required to add commnet")
  }

  if (!content.trim()) {
    throw new ApiError(
      400,
      "cannot add a empty string as comment, please provide a valid comment"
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

  if(!content){
    throw new ApiError(400, "content is required to update commnet")
  }


  if (!content.trim()) {
    throw new ApiError(
      400,
      "cannot add a empty string as comment, please provide a valid comment"
    );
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

  // TODO: delete a comment
  
  if (!commentId) {
    throw new ApiError(400, "comment id is required");
  }

  if (!isValidObjectId(commentId)) {
    throw new ApiError(400, "comment id is invalid");
  }

  const updatedComment = await Comment.findOneAndDelete(
    { _id: commentId, owner: req.user._id },
  ).populate("owner", "username fullname avatar");

  if (!updatedComment) {
    throw new ApiError(
      404,
      "comment not found or you are not authorized to delete it"
    );
  }

  return res
    .status(200)
    .json(new ApiResponse(200, updatedComment, "comment deleted successfully"));
});

export { getVideoComments, addComment, updateComment, deleteComment };
