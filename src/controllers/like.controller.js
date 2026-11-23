import mongoose, { isValidObjectId } from "mongoose";
import { Like } from "../models/like.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";

const toggleVideoLike = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  //TODO: toggle like on video

  // 1. Get videoId from req.params.
  // 2. Get the current user's ID from req.user._id
  // 3. Validate the video ID.
  // 4. Check whether the video exists.
  // 5. Now check the Like collection using these two conditions:
  //    - video matches the requested video ID.
  //    - likeBy matches the logged-in user's ID.
  // 6. If a matching Like document exists, delete it.
  // 7. Otherwise, create a new Like document.

  let result;
  let message;
 

  if (!videoId) {
    throw new ApiError(400, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }

  // check if video really exist
  const video = await Video.findById(videoId);

  if (!video) {
    throw new ApiError(404, "video not found");
  }

  // if there is already a like by the user delete it

  const deletedLike = await Like.findOneAndDelete({
    video: videoId,
    likeBy: req.user._id,
  });

  if (!deletedLike) {
    const likedDocument = await Like.create({
      video: videoId,
      likeBy: req.user._id,
    });

    result = likedDocument;
    message = "video liked successfully";
   
  } else {
    result = deletedLike;
    message = "video unliked successfully";
    

  }

  
   // Get latest total likes
   const totalLikes = await Like.countDocuments({ video: videoId });

  return res.status(200).json(new ApiResponse(200, {result, totalLikes}, message));
});



// jo bhi comment pe like honge unke document me ho sakta hai videoid na ho because we 
// liking commnet based on their comment id
const toggleCommentLike = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  //TODO: toggle like on comment

  let result;
  let message;

  if (!commentId) {
    throw new ApiError(400, "commentId is required");
  }

  if (!isValidObjectId(commentId)) {
    throw new ApiError(400, "Invalid commentId");
  }

  // check if comment really exist
  const comment = await Comment.findById(commentId);

  if (!comment) {
    throw new ApiError(404, "comment not found");
  }

  // if there is already a like by the user, delete it

  const deletedComment = await Like.findOneAndDelete({
    comment: commentId,
    likeBy: req.user._id,
  });

  if (!deletedComment) {
    const likedDocument = await Like.create({
      comment: commentId,
      likeBy: req.user._id,
    });

    result = likedDocument;
    message = "comment liked successfully";
  } else {
    result = deletedComment;
    message = "comment unliked successfully";
  }

   // Get latest total likes
   const totalCommentLikes = await Like.countDocuments({ comment: commentId });

  return res.status(200).json(new ApiResponse(200, {result,totalCommentLikes}, message));
});

const getLikedVideos = asyncHandler(async (req, res) => {
  //TODO: get all liked videos

  const likedVideos = await Like.aggregate([
    // only take out liked videos
    // we have also added "video:{$exist:true,$ne:null}" because if its not there
    // match will fetch all like documents
    // without even figuring out that its comment like or video like
    // so it can fetch comment like also
    // thats why this object "video:{$exist:true,$ne:null}" this object ensure that like documents with video
    {
      $match: {
        likeBy: req.user._id,
        video: { $exists: true, $ne: null },
      },
    },

    {
      $lookup: {
        from: "videos",
        localField: "video",
        foreignField: "_id",
        as: "video",
        pipeline: [
          {
            $project: {
              title: 1,
              description: 1,
              thumbnail: 1,
              duration: 1,
              views: 1,
              owner: 1,
              createdAt: 1,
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
        ],
      },
    },

    {
      $addFields: {
        video: {
          $first: "$video",
        },
      },
    },


  ]);


  return res
  .status(200)
  .json(
    new ApiResponse(200, likedVideos, "all liked videos fetched successfully")
  )
});

export { toggleCommentLike, toggleVideoLike, getLikedVideos };


// when wed delete some video sfater its like document should also be deleted take it 
// when a video gets deleted its related field should also be deleted - videolike commmentlike comment