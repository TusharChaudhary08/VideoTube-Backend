import mongoose, { isValidObjectId } from "mongoose";
import { Video } from "../models/video.model.js";
import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  deleteFromCloudinary,
  uploadOnCloudinary,
} from "../utils/cloudinary.js";
import { Like } from "../models/like.model.js";
import { Comment } from "../models/comment.model.js";
import { Playlist } from "../models/playlist.model.js";

const getAllVideos = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    query,
    sortBy = "createdAt",
    sortType = "asc",
    userId,
  } = req.query;
  //TODO: get all videos based on query, sort, pagination

  const pageNumber = Number(page);
  const limitNumber =  Math.min(Number(limit), 100); // max limit 100

  if (
    !Number.isInteger(pageNumber) ||
    !Number.isInteger(limitNumber) ||
    pageNumber < 1 ||
    limitNumber < 1
  ) {
    throw new ApiError(400, "invalid page or limit");
  }

  //step 1 filter
  const filter = { isPublished: true };

  if (query) {
    filter.$or = [
      { title: { $regex: query, $options: "i" } },
      { description: { $regex: query, $options: "i" } },
    ];
  }

  if (userId) {
    if (!isValidObjectId(userId)) {
      throw new ApiError(400, "Invalid videoId");
    }
    filter.owner = userId;
  }

  // note :
  // in filter if no query or userId id came the filter object will be empty
  // and in .find() if we pass empty object it will return all the available video documents

  // step 2 sorting

  const allowedSortByFields = ["createdAt", "views", "title", "duration"];

  const isAllowedSortByField = allowedSortByFields.includes(sortBy);
  if (!isAllowedSortByField) {
    throw new ApiError(
      400,
      "incoming sortBy field is not matching with allowed sortBy fields"
    );
  }

  const allowedSortTypeFields = ["asc", "desc"];

  const isAllowedSortTypeField = allowedSortTypeFields.includes(sortType);

  if (!isAllowedSortTypeField) {
    throw new ApiError(
      400,
      "incoming sortType field is not matching with allowed sortType fields"
    );
  }

  // sort option is compulsory and required field
  const sortOption = {};

  // there are two sort types ascending or descending and they will sent here like this "asc" and "desc"
  // but mongodb not understand that "asc" or "desc", it understand 1 as ascending and -1 as descending so we have make them like this

  const sortOrder = sortType === "asc" ? 1 : -1;

  sortOption[sortBy] = sortOrder;

  // note :
  // if sortOption is empty then .sort() will do nothing and return documents as they are in collection

  //step 3 pagination
  const skip = (pageNumber - 1) * limitNumber; // parsing them to avoid anyerror

  // step 4 now finding the videos
  const fetchedVideos = await Video.find(filter)
    .populate("owner", "username fullname avatar")
    .sort(sortOption)
    .skip(skip)
    .limit(limitNumber)
    .select("-videoFile");

  // step - 5
  // count how many videos in response
  const totalVideos = await Video.countDocuments(filter);

  // step - 6
  // pagination detail
  const totalPages = Math.ceil(totalVideos / limitNumber);
  const hasNextPage = pageNumber < totalPages;
  const hasPrevPage = pageNumber > 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos: fetchedVideos,
        pagination: {
          totalVideos,
          totalPages,
          currentPage: pageNumber,
          hasNextPage,
          hasPrevPage,
        },
      },
      "videos fetched successfully"
    )
  );
});

const publishAVideo = asyncHandler(async (req, res) => {
  const { title, description } = req.body;

  if (!title) {
    throw new ApiError(400, "title is required");
  }

  if (!description) {
    throw new ApiError(400, "description is required");
  }

  const videoFileLocalPath = req.files?.videoFile?.[0]?.path;
  const thumbnailLocalPath = req.files?.thumbnail?.[0]?.path;

  if (!videoFileLocalPath) {
    throw new ApiError(400, "video file is required");
  }

  if (!thumbnailLocalPath) {
    throw new ApiError(400, "thumbnail is required");
  }

  let videoFile;
  let thumbnail;

  try {
    // Step 1: Upload uploadOnCloudiary
    videoFile = await uploadOnCloudinary(videoFileLocalPath);

    if (!videoFile?.url || !videoFile?.public_id) {
      throw new ApiError(500, "Error uploading video to Cloudinary");
    }

    // Step 2: Upload thumbnail
    thumbnail = await uploadOnCloudinary(thumbnailLocalPath);

    if (!thumbnail?.url || !thumbnail?.public_id) {
      throw new ApiError(500, "Error uploading thumbnail to Cloudinary");
    }

    // Step 3: Create video document
    const video = await Video.create({
      videoFile: {
        url: videoFile.url,
        publicId: videoFile.public_id,
      },
      thumbnail: {
        url: thumbnail.url,
        publicId: thumbnail.public_id,
      },
      title: title.trim(),
      description: description.trim(),
      duration: videoFile.duration,
      isPublished: true,
      owner: req.user._id,
    });

    await video.populate("owner", "username fullname avatar");

    return res
      .status(201)
      .json(new ApiResponse(201, video, "video published successfully"));
  } catch (error) {
    // Cleanup successfully uploaded Cloudinary files if anything fails
    const cleanupTasks = [];

    if (videoFile?.public_id) {
      cleanupTasks.push(deleteFromCloudinary(videoFile.public_id));
    }

    if (thumbnail?.public_id) {
      cleanupTasks.push(deleteFromCloudinary(thumbnail.public_id));
    }

    // Don't let cleanup failure hide the original error
    await Promise.allSettled(cleanupTasks);

    throw error;
  }
});

// purpose of getVideoById
// Fetches video details without incrementing the view count, unlike watchVideo.
// Used by the owner to preview videos before publishing, access unpublished
// drafts, edit video details, and manage their videos from the dashboard.
// Also useful for retrieving video information before performing actions
// such as publishing, unpublishing, or deleting a video.

// The owner condition ensures that only the actual owner can access
// their published or unpublished videos, keeping their drafts private.
const getVideoById = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  //TODO: get video by id

  if (!videoId) {
    throw new ApiError(400, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }

  // it can also return the unpublished videos
  const fetchedVideo = await Video.findOne({
    _id: videoId,
    owner: req.user._id,
  }).populate("owner", "username fullname avatar");
  if (!fetchedVideo) {
    throw new ApiError(404, "video not found");
  }

  // Get latest total likes
  const totalLikes = await Like.countDocuments({ video: videoId });

  // Get latest total comment count
  const totalComment = await Comment.countDocuments({ video: videoId });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { fetchedVideo, totalLikes, totalComment },
        "video details fetched successfully"
      )
    );
});
// its for fetching video playback when somewnats to watch the video with incresing the views
const watchVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  //TODO: get video by id

  if (!videoId) {
    throw new ApiError(400, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }

  const fetchedVideo = await Video.findOneAndUpdate(
    { _id: videoId, isPublished: true },
    { $inc: { views: 1 } }, // here $inc counts every playback request as a view, not necessarily a unique view. that fine for now
    { new: true }
  ).populate("owner", "username fullname avatar");

  if (!fetchedVideo) {
    throw new ApiError(404, "video not found");
  }
// if prevously watched remove the previous entry 
  await User.findByIdAndUpdate(req.user._id, {
  $pull: {
    watchHistory: videoId,
  },
});
// and move the video to top in watchHistory
  await User.findByIdAndUpdate(
    req.user._id, 
    {
    $push: {
      watchHistory: {
        $each: [{video:videoId,watchedAt: Date.now()}],
        $position: 0,
      },
    },
    }
);

  // Get latest total likes count
  const totalLikes = await Like.countDocuments({ video: videoId });

  // Get latest total comment count
  const totalComment = await Comment.countDocuments({ video: videoId });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { fetchedVideo, totalLikes, totalComment },
        "video fetched for playback successfully"
      )
    );
});

const updateVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { title, description } = req.body;
  //TODO: update video details like title, description, thumbnail

  if (!videoId) {
    throw new ApiError(404, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }

  if (!title && !description && !req.file?.path) {
    throw new ApiError(400, "Atleast provide one field to update");
  }

  if (title !== undefined && title.trim() === "") {
    throw new ApiError(
      400,
      "title cant be a empty string please provide a valid title"
    );
  }

  if (description !== undefined && description.trim() === "") {
    throw new ApiError(
      400,
      "discription cant be a empty string please provide a valid description"
    );
  }

  const updateFields = {};

  if (title !== undefined) {
    updateFields.title = title.trim();
  }

  if (description !== undefined) {
    updateFields.description = description.trim();
  }

  // if thumbnail exist then do thumbnail operation

  const newThumbnailLocalPath = req.file?.path;

  let oldThumbnailPublicId;

  let newUploadedThumbnailPublicId;

  if (newThumbnailLocalPath) {
    const video = await Video.findOne({ _id: videoId, owner: req.user._id });

    if (!video) {
      throw new ApiError(
        404,
        "video not found or you are not authorized to update it"
      );
    }

    oldThumbnailPublicId = video.thumbnail?.publicId;

    const newUploadedThumbnail = await uploadOnCloudinary(
      newThumbnailLocalPath
    );

    if (!newUploadedThumbnail?.url || !newUploadedThumbnail?.public_id) {
      throw new ApiError(500, " error while uploading thumbnail to cloudinary");
    }
    // if incase the database fails to update document, delete the uploaded thumbnail
    newUploadedThumbnailPublicId = newUploadedThumbnail.public_id;

    updateFields.thumbnail = {
      url: newUploadedThumbnail.url,
      publicId: newUploadedThumbnail.public_id,
    };
  }

  let updatedVideo;
  try {
    updatedVideo = await Video.findOneAndUpdate(
      { _id: videoId, owner: req.user._id },
      {
        $set: updateFields,
      },
      {
        returnDocument: "after",
      }
    ).populate("owner", "username fullname avatar");

    if (!updatedVideo) {
      throw new ApiError(404, "video not found or not published");
    }
  } catch (error) {
    if (newUploadedThumbnailPublicId) {
      await deleteFromCloudinary(newUploadedThumbnailPublicId);
    }

    throw error;
  }

  // delete old thumbnail
  if (newThumbnailLocalPath && oldThumbnailPublicId) {
    await deleteFromCloudinary(oldThumbnailPublicId);
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, updatedVideo, "video details updated successfully")
    );
});

const deleteVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  //TODO: delete video

  // get the video id and validate the id
  // get video document
  // get videoFile public._id and thumbnail._id
  // now get the video to be deleted with method findByIdAndDelete()
  // now the important part we have to verify the user whose requesting to delete the video , is the real owner of video
  // for that we already have req.user._id from verifyJWT
  // so now do findByIdAndDelete({ _id : videoId, owner:req.user._id})
  // if the video deleted successfully delete videoFile and thumbnail from clodinary
  // and last send response

  let deletedVideo;
  let videoFilePublicId;
  let thumbnailPublicId;

  if (!videoId) {
    throw new ApiError(400, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    // All database operations here
    // Pass { session } to each operation

    const video = await Video.findOne({
      _id: videoId,
      owner: req.user._id,
    }).session(session);

    if (!video) {
      throw new ApiError(404, "video not found");
    }

    videoFilePublicId = video.videoFile?.publicId;

    thumbnailPublicId = video.thumbnail?.publicId;

    // step1 delete the video

    deletedVideo = await Video.findOneAndDelete(
      {
        _id: videoId,
        owner: req.user._id,
      },
      { session }
    );

    if (!deletedVideo) {
      throw new ApiError(
        404,
        "Video not found or you are not authorized to delete it"
      );
    }

    // step2 now delete all the related like documents videolike

    await Like.deleteMany({ video: videoId }, { session });

    // step3 now delete the commentlikes:

    // for this find commentid from comment model using videoid
    // now extract them out of object and put them in array
    // and for that we used .map() which return a array of id

    // now important part: how $in works
    // $in checks whether the value of the `comment` field
    // matches any one of the IDs present in the commentIds array.
    // If a match is found, delete that Like document.

    const comments = await Comment.find({ video: videoId })
      .select("_id")
      .session(session);

    // now comment is like this [ {_id:c1}, {_id:c2} ,{_id:c3}]
    // we have to extract them out of object and put them in array

    const commentIdArray = comments.map((comment) => comment._id);

    // now delete the commentlikes:

    // now important part: how $in works
    // $in checks whether the value of the `comment` field
    // matches any one of the IDs present in the commentIds array.
    // If a match is found, delete that Like document.
    await Like.deleteMany({ comment: { $in: commentIdArray } }, { session });

    // step4 now delete all the comments

    await Comment.deleteMany({ video: videoId }, { session });

    // step5 also remove from all the playlist
    await Playlist.updateMany(
      { videos: videoId },
      {
        $pull: {
          videos: videoId,
        },
      },
      { session }
    );

    // step6 also remove the video from watch history

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    await session.endSession();
  }
  // now delete files from cloudinary
  await deleteFromCloudinary(videoFilePublicId);
  await deleteFromCloudinary(thumbnailPublicId);

  return res
    .status(200)
    .json(new ApiResponse(200, deletedVideo, "video deleted successfully"));
});

const togglePublishStatus = asyncHandler(async (req, res) => {
  const { videoId } = req.params;

  if (!videoId) {
    throw new ApiError(400, "videoId is required");
  }

  if (!isValidObjectId(videoId)) {
    throw new ApiError(400, "Invalid videoId");
  }
  // to do everyting in one request we will use aggregation pipeline inside the method
  const updatedVideoDocument = await Video.findOneAndUpdate(
    { _id: videoId, owner: req.user._id },
    [
      {
        $set: {
          isPublished: { $not: ["$isPublished"] },
        },
      },
    ],

    {
      returnDocument: "after",
      updatePipeline: true,
    }
  );

  if (!updatedVideoDocument) {
    throw new ApiError(404, "video not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedVideoDocument,
        "publish status changed successfully"
      )
    );
});

export {
  getAllVideos,
  publishAVideo,
  getVideoById,
  watchVideo,
  updateVideo,
  deleteVideo,
  togglePublishStatus,
};
