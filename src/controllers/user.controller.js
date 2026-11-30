import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { User } from "../models/user.model.js";
import {
  deleteFromCloudinary,
  uploadOnCloudinary,
} from "../utils/cloudinary.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";
import { Playlist } from "../models/playlist.model.js";
import { Subscription } from "../models/subscription.model.js";

const registerUser = asyncHandler(async (req, res) => {
  // steps
  // get the user detail from frontend
  // validatioon - check not empty
  // check if user already exist : username email
  // check for images  and avtar
  // upload them to cloudinary
  // create user object , create entry in db
  // remove password and refresh token field from response
  // check for user creation
  // return res

  const { username, fullname, email, password } = req.body;

  // validation

  //   if (username === "") {
  //     throw new ApiError(400, "username is compulsory")
  //   }
  // we can do check like this for each field but we have more efficent way

  // and this is that way

  // 1. every field must be text
  // this must come first: a missing field is undefined, and a number or object would crash on .trim()
  if (
    [username, fullname, email, password].some((f) => typeof f !== "string")
  ) {
    throw new ApiError(
      400,
      "username, fullname, email and password are required"
    );
  }

  // 2. trimmed copies, so spaces-only values count as empty
  // username is lowercased here because the regex below only allows lowercase letters
  const cleanUsername = username.trim().toLowerCase();
  const cleanFullname = fullname.trim();
  const cleanEmail = email.trim();

  // 3. username: 3-30 characters, only letters, numbers and underscore
  if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
    throw new ApiError(
      400,
      "username must be 3-30 characters: letters, numbers and underscore only"
    );
  }

  // 4. fullname: 1-50 characters
  if (!cleanFullname) {
    throw new ApiError(
      400,
      "invalid fullname, fullname must be a non-empty string"
    );
  }

  if (cleanFullname.length > 50) {
    throw new ApiError(400, "fullname must be 1-50 characters");
  }

  // 5. email: checks
  if (!cleanEmail) {
    throw new ApiError(400, "invalid email, email must be a non-empty string");
  }

  if (cleanEmail.length > 254) {
    throw new ApiError(400, "email is too long");
  }

  // simple format check: something@something.something
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new ApiError(400, "email format is invalid");
  }

  // 6. password: same rule as changeCurrentPassword (8-72 characters)
  // not trimmed on purpose: spaces can be part of a password, so we save it exactly as typed
  if (typeof password !== "string" || !password.trim()) {
    throw new ApiError(400, "password is required");
  }

  if (password.length < 8 || password.length > 72) {
    throw new ApiError(400, "Password must be 8-72 characters");
  }

  // check if user already exist : username email
  const existingUser = await User.findOne({
    $or: [{ email: cleanEmail }, { username: cleanUsername }],
  });

  if (existingUser) {
    throw new ApiError(409, "User already exist");
  }
  // check for images and avtar
  const avatarLocalPath = req.files?.avatar?.[0]?.path;

  let coverImageLocalPath;
  if (
    req.files &&
    Array.isArray(req.files.coverImage) &&
    req.files.coverImage.length > 0
  ) {
    coverImageLocalPath = req.files?.coverImage?.[0]?.path;
  }

  if (!avatarLocalPath) {
    throw new ApiError(400, "avatar file is required");
  }

  let avatar;
  let coverImage;
  let createdUser;
  try {
    // upload to cloudinary
    avatar = await uploadOnCloudinary(avatarLocalPath);

    if (!avatar?.url || !avatar?.public_id) {
      throw new ApiError(500, "error while uploading avatar to cloudinary");
    }

    if (coverImageLocalPath) {
      coverImage = await uploadOnCloudinary(coverImageLocalPath);

      if (!coverImage?.url || !coverImage?.public_id) {
        throw new ApiError(
          500,
          "error while uploading coverImage to cloudinary"
        );
      }
    }

    // incase database query fails and registeration fails clear uploded documents

    // console.log(avatar);
    // create user object , create entry in db

    const user = await User.create({
      fullname: cleanFullname,
      email: cleanEmail,
      password,
      username: cleanUsername,
      avatar: {
        url: avatar.url,
        publicId: avatar.public_id,
      },
      coverImage: {
        url: coverImage?.url || "",
        publicId: coverImage?.public_id || "",
      },
    });

    // check if user is really created or not

    createdUser = await User.findById(user._id).select(
      "-password -refreshToken"
    );

    if (!createdUser) {
      throw new ApiError(
        500,
        "something went wrong while registering the user"
      );
    }
  } catch (error) {
    // Cleanup uploaded files if registration fails
    const cleanupTasks = [];

    if (avatar?.public_id) {
      cleanupTasks.push(deleteFromCloudinary(avatar.public_id));
    }

    if (coverImage?.public_id) {
      cleanupTasks.push(deleteFromCloudinary(coverImage.public_id));
    }

    await Promise.allSettled(cleanupTasks);

    throw error;
  }

  return res
    .status(201)
    .json(new ApiResponse(201, createdUser, "User registered successfully"));
});
// function to generte access token and refresh token this not a controller its used inside controller
const generateAccessAndRefreshTokens = async (userId) => {
  try {
    const existingUser = await User.findById(userId);

    if (!existingUser) {
      throw new ApiError(404, "user does not exist");
    }

    const accessToken = existingUser.generateAccessToken();
    const refreshToken = existingUser.generateRefreshToken();

    existingUser.refreshToken = refreshToken;

    await existingUser.save({ validateBeforeSave: false });

    return { accessToken, refreshToken };
  } catch (error) {
    throw new ApiError(
      500,
      "something went wrong while generating the Access and Refresh Token"
    );
  }
};

const loginUser = asyncHandler(async (req, res) => {
  // steps
  // get user detail from req.body
  // validate the username, email
  // check password
  // access refresh token
  // send cookie

  const { username, email, password } = req.body;

  // validate the username and email

  // a value only counts if it is a non-empty string
  // these are just boolean variable which contains true or false based on accepted username and email format
  const hasUsername = typeof username === "string" && username.trim() !== "";
  const hasEmail = typeof email === "string" && email.trim() !== "";

  if (!hasUsername && !hasEmail) {
    throw new ApiError(
      400,
      "username or email, at least one of them is required"
    );
  }

  // validate password
  if (typeof password !== "string" || !password.trim()) {
    throw new ApiError(400, "password is required");
  }

  const conditions = [];
  if (hasUsername) conditions.push({ username: username.trim() });
  if (hasEmail) conditions.push({ email: email.trim() });

  // find the user in database
  const existingUser = await User.findOne({
    $or: conditions,
  });

  if (!existingUser) {
    throw new ApiError(404, "user does not exist");
  }

  // if found the user then check the passoword
  // all the methods that we have made for password checking in userSchema.methods will be available in this instanse of user that we received from findOne()
  const isPasswordCorrect = await existingUser.isPasswordCorrect(password);

  if (!isPasswordCorrect) {
    throw new ApiError(401, "incorrect password");
  }

  // genrate access token and refreshToken

  const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(
    existingUser._id
  );

  // retriving the updated user after genarating the Access and Refresh token

  const updatedUser = await User.findById(existingUser._id).select(
    "-password -refreshToken"
  );

  // these are option for cookies in default cookies can be modified in frontend but these option make cookies more secure so they can only be modified in backend
  const option = {
    httpOnly: true,
    secure: true,
  };

  return res
    .status(200)
    .cookie("accessToken", accessToken, option)
    .cookie("refreshToken", refreshToken, option)
    .json(
      new ApiResponse(
        200,
        {
          user: updatedUser,
          accessToken,
          refreshToken,
        },
        "User logged in successfully"
      )
    );
});

const logOutUser = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.user._id,
    {
      $unset: {
        refreshToken: 1, // this removes the field from document
      },
    },
    {
      returnDocument: "after", // return the updated document after the update operation
    }
  )

  const option = {
    httpOnly: true,
    secure: true,
  };

  return res
    .status(200)
    .clearCookie("accessToken", option)
    .clearCookie("refreshToken", option)
    .json(new ApiResponse(200, {}, "user logged out successfully"));
});

const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    req.cookies.refreshToken || req.body.refreshToken;

  if (!incomingRefreshToken) {
    throw new ApiError(401, "unauthorized request, refresh token is required");
  }

  try {
    const decodedToken = jwt.verify(
      incomingRefreshToken,
      process.env.REFRESH_TOKEN_SECRET
    );

    const user = await User.findById(decodedToken._id);

    if (!user) {
      throw new ApiError(401, "user not found, invalid refresh token");
    }

    if (incomingRefreshToken !== user?.refreshToken) {
      throw new ApiError(401, "refresh token is expired or used");
    }

    const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(
      user._id
    );

    const option = {
      httpOnly: true,
      secure: true,
    };

    res
      .status(200)
      .cookie("accessToken", accessToken, option)
      .cookie("refreshToken", refreshToken, option)
      .json(
        new ApiResponse(
          200,
          {
            accessToken,
            refreshToken,
          },
          "Access token refreshed successfully"
        )
      );
  } catch (error) {
    throw new ApiError(401, error?.message || "invalid refresh token");
  }
});

const changeCurrentPassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;

  if (
    typeof oldPassword !== "string" ||
    typeof newPassword !== "string" ||
    !oldPassword.trim() ||
    !newPassword.trim()
  ) {
    throw new ApiError(
      400,
      "Old password and new password must be non-empty strings"
    );
  }

  if (oldPassword === newPassword) {
    throw new ApiError(400, "New password must be different from old password");
  }

  if (newPassword.length < 8 || newPassword.length > 72) {
    throw new ApiError(400, "Password must be 8-72 characters");
  }

  const user = await User.findById(req.user?._id);

  if (!user) {
    throw new ApiError(404, "user not found");
  }

  const isOldPasswordCorrect = await user.isPasswordCorrect(oldPassword);

  if (!isOldPasswordCorrect) {
    throw new ApiError(400, "old password is incorrect");
  }

  user.password = newPassword;

  await user.save({ validateBeforeSave: false });

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Password changed successfully"));
});

const getCurrentUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(new ApiResponse(200, req.user, "current user fetched successfully"));
});

const changeFullname = asyncHandler(async (req, res) => {
  const { fullname } = req.body;

  if (typeof fullname !== "string" || !fullname.trim()) {
    throw new ApiError(
      400,
      "invalid fullname, fullname must be a non-empty string"
    );
  }

  if (fullname.trim().length > 50) {
    throw new ApiError(400, "fullname must be 1-50 characters");
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        fullname: fullname.trim(),
      },
    },
    {
      returnDocument: "after",
    }
  ).select("-password -refreshToken");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "Fullname changed successfully"));
});

const changeEmail = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (typeof email !== "string" || !email.trim()) {
    throw new ApiError(400, "invalid email, email must be a non-empty string");
  }

  const cleanEmail = email.trim();

  if (cleanEmail.length > 254) {
    throw new ApiError(400, "email is too long");
  }

  // simple format check: something@something.something
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new ApiError(400, "email format is invalid");
  }

  // Check if the email is already registered to another user.
  // We use findOne() to search for a user whose email matches cleanEmail.
  // The _id: { $ne: req.user._id } condition excludes the currently logged-in user from the search.
  // This is important because the user is allowed to keep their existing email.
  // If another user is found with the same email, emailTaken will contain that user document.
  // In that case, we throw a 409 Conflict error because the email is already in use.

  // suppose the logged-in user's current email is abc@gmail.com.
  // - Scenario 1: User submits abc@gmail.com (their existing email). The query excludes their own _id, so no matching user is found. The update is allowed.
  // - Scenario 2: User submits xyz@gmail.com, which belongs to another user. The query finds that user and throws a 409 Conflict error.
  // - Scenario 3: User submits a completely new email. No matching user is found, so the update is allowed

  const emailTaken = await User.findOne({
    email: cleanEmail,
    _id: { $ne: req.user._id },
  });

  if (emailTaken) {
    throw new ApiError(409, "email already in use");
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        email: cleanEmail,
      },
    },
    {
      returnDocument: "after",
    }
  ).select("-password -refreshToken");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "email changed successfully"));
});

const changeUserAvatar = asyncHandler(async (req, res) => {
  // steps
  // retrive the old avatar public id
  // then get the new avatar local path
  // then upload the avatar to cloudinary
  // update the database with the new uploaded file url and public id
  // then remove the old avatar from cloudinary using the old avatar public id

  const user = await User.findById(req.user?._id);

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const oldAvatarPublicId = user.avatar.publicId;

  const avatarLocalPath = req.file?.path;

  if (!avatarLocalPath) {
    throw new ApiError(400, "please provide the avatar");
  }

  let avatar;
  let updatedUser;

  try {
    avatar = await uploadOnCloudinary(avatarLocalPath);

    if (!avatar?.url || !avatar?.public_id) {
      throw new ApiError(400, "error while uploading the avatar on cloudinary");
    }

    updatedUser = await User.findByIdAndUpdate(
      req.user?._id,
      {
        $set: {
          avatar: {
            url: avatar.url,
            publicId: avatar.public_id,
          },
        },
      },
      {
        returnDocument: "after",
      }
    ).select("-password -refreshToken");

    if (!updatedUser) {
      throw new ApiError(500, "error while updating the avatar");
    }
  } catch (error) {
    if (avatar?.public_id) {
      await deleteFromCloudinary(avatar?.public_id);
    }

    throw error;
  }
  // delete the old avatar
  await deleteFromCloudinary(oldAvatarPublicId);

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "avatar changed successfully"));
});

const changeUserCoverImage = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user?._id);

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const oldCoverImagePublicId = user.coverImage.publicId;

  const coverImageLocalPath = req.file?.path;

  if (!coverImageLocalPath) {
    throw new ApiError(400, "please provide the cover image");
  }

  let coverImage;
  let updatedUser;
  try {
    coverImage = await uploadOnCloudinary(coverImageLocalPath);

    if (!coverImage?.url || !coverImage?.public_id) {
      throw new ApiError(
        400,
        "error while uploading the cover image on cloudinary"
      );
    }

    updatedUser = await User.findByIdAndUpdate(
      req.user?._id,
      {
        $set: {
          coverImage: {
            url: coverImage.url,
            publicId: coverImage.public_id,
          },
        },
      },
      {
        returnDocument: "after",
      }
    ).select("-password -refreshToken");

    if (!updatedUser) {
      throw new ApiError(500, "error while updating the cover image");
    }
  } catch (error) {
    if (coverImage?.public_id) {
      await deleteFromCloudinary(coverImage?.public_id);
    }
    throw error;
  }
  // delete the old cover image
  await deleteFromCloudinary(oldCoverImagePublicId);

  return res
    .status(200)
    .json(
      new ApiResponse(200, updatedUser, "cover image changed successfully")
    );
});

const getUserChannelProfile = asyncHandler(async (req, res) => {
  const { username } = req.params;

  if (!username?.trim()) {
    throw new ApiError(400, "username is required!");
  }

  const channel = await User.aggregate([
    {
      $match: {
        username: username?.toLowerCase(),
      },
    },

    // finding subscriber
    {
      $lookup: {
        from: "subscriptions",
        localField: "_id",
        foreignField: "channel",
        as: "subscribers",
      },
    },
    // how many other channel the user has subscribed
    {
      $lookup: {
        from: "subscriptions",
        localField: "_id",
        foreignField: "subscriber",
        as: "subscribedTo",
      },
    },

    {
      $addFields: {
        subscriberCount: {
          $size: "$subscribers",
        },
        channelSubscribedToCount: {
          $size: "$subscribedTo",
        },
        isSubscribed: {
          $in: [
            new mongoose.Types.ObjectId(req.user?.id),
            "$subscribers.subscriber",
          ],
        },
      },
    },

    {
      $project: {
        username: 1,
        fullname: 1,
        avatar: 1,
        coverImage: 1,
        subscriberCount: 1,
        isSubscribed: 1,
        channelSubscribedToCount: 1,
      },
    },
  ]);

  if (!channel?.length) {
    throw new ApiError(404, "channel does not exists");
  }
  return res
    .status(200)
    .json(
      new ApiResponse(200, channel[0], "user channel fetched successfully")
    );
});

const getWatchHistory = asyncHandler(async (req, res) => {
  const user = await User.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(req.user._id),
      },
    },
    {
      $lookup: {
        from: "videos",
        let: {
          history: {
            $map: {
              input: "$watchHistory",
              as: "item",
              in: "$$item.video",
            },
          },

          historyItems: "$watchHistory",
        },
        pipeline: [
          {
            $match: {
              isPublished: true,
              $expr: {
                $in: ["$_id", "$$history"],
              },
            },
          },
          // populate video owner details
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
          // Convert owner array into an object
          {
            $addFields: {
              owner: { $first: "$owner" },
            },
          },

          // Get original position of each video
          {
            $addFields: {
              watchOrder: {
                $indexOfArray: ["$$history", "$_id"],
              },
            },
          },

          // Maintain watch history order
          {
            $sort: {
              watchOrder: 1,
            },
          },

          // Remove temporary field
          {
            $project: {
              watchOrder: 0,
            },
          },

          // Find the matching history entry
          {
            $addFields: {
              historyItem: {
                $arrayElemAt: [
                  {
                    $filter: {
                      input: "$$historyItems",
                      as: "item",
                      cond: {
                        $eq: ["$$item.video", "$_id"],
                      },
                    },
                  },
                  0,
                ],
              },
            },
          },

          // Extract watchedAt
          {
            $addFields: {
              watchedAt: "$historyItem.watchedAt",
            },
          },
          // Remove the temporary field
          {
            $project: {
              historyItem: 0,
            },
          },
        ],
        as: "watchHistory",
      },
    },
  ]);

  if (!user.length) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        user[0].watchHistory,
        "watch history fetched successfully"
      )
    );
});

const deleteUserAccount = asyncHandler(async (req, res) => {
  //require password to delete account
  const { password } = req.body;

  if (typeof password !== "string" || !password.trim()) {
    throw new ApiError(400, "password is invalid");
  }
  // check user 
  const user = await User.findById(req.user._id);
  
  if (!user) {
    throw new ApiError(404, "user not found");
  }

  const isPasswordCorrect = await user.isPasswordCorrect(password);

  if (!isPasswordCorrect) {
    throw new ApiError(400, "password is incorrect");
  }

  const userId = req.user._id;

  const session = await mongoose.startSession();

  let cloudinaryAssets = [];

  try {
    await session.withTransaction(async () => {
      // 1. Find the user
      const user = await User.findById(userId).session(session);

      if (!user) {
        throw new ApiError(404, "User not found");
      }

      // 2. Get user's videos
      const videos = await Video.find({ owner: userId })
        .select("videoFile.publicId thumbnail.publicId")
        .session(session);

      const videoIds = videos.map((video) => video._id);

      // 3. Get user's comments and comments on their videos
      const commentFilter = {
        $or: [{ owner: userId }, { video: { $in: videoIds } }],
      };

      const comments = await Comment.find(commentFilter)
        .select("_id")
        .session(session);

      const commentIds = comments.map((comment) => comment._id);

      // 4. Collect Cloudinary assets for later deletion
      cloudinaryAssets.push(
        { publicId: user.avatar?.publicId, resourceType: "image" },
        { publicId: user.coverImage?.publicId, resourceType: "image" }
      );

      for (const video of videos) {
        cloudinaryAssets.push(
          {
            publicId: video.videoFile.publicId,
            resourceType: "video",
          },
          {
            publicId: video.thumbnail.publicId,
            resourceType: "image",
          }
        );
      }

      // 5. Delete all related likes
      await Like.deleteMany(
        {
          $or: [
            { likeBy: userId },
            { video: { $in: videoIds } },
            { comment: { $in: commentIds } },
          ],
        },
        { session }
      );

      // 6. Delete related comments
      await Comment.deleteMany(commentFilter, { session });

      // 7. Remove deleted videos from other users' playlists
      await Playlist.updateMany(
        {},
        {
          $pull: {
            videos: { $in: videoIds },
          },
        },
        { session }
      );

      // 8. Delete playlists owned by the user
      await Playlist.deleteMany({ owner: userId }, { session });

      // 9. Delete subscriptions
      await Subscription.deleteMany(
        {
          $or: [{ subscriber: userId }, { channel: userId }],
        },
        { session }
      );

      // 10. Remove deleted videos from everyone's watch history
      await User.updateMany(
        {},
        {
          $pull: {
            watchHistory: {
              video: { $in: videoIds },
            },
          },
        },
        { session }
      );

      // 11. Delete user's videos
      await Video.deleteMany({ owner: userId }, { session });

      // 12. Finally delete the user
      await User.deleteOne({ _id: userId }, { session });
    });
  } finally {
    await session.endSession();
  }

  // 13. Delete Cloudinary assets after transaction commits
  await Promise.allSettled(
  cloudinaryAssets.map(({ publicId, resourceType }) =>
    deleteFromCloudinary(publicId, resourceType)
  )
);

  // 14. Clear authentication cookies
  const options = {
    httpOnly: true,
    secure: true,
  };

  return res
    .status(200)
    .clearCookie("accessToken", options)
    .clearCookie("refreshToken", options)
    .json(new ApiResponse(200, {}, "Account deleted successfully"));
});

export {
  registerUser,
  loginUser,
  logOutUser,
  refreshAccessToken,
  changeCurrentPassword,
  getCurrentUser,
  changeFullname,
  changeEmail,
  changeUserAvatar,
  changeUserCoverImage,
  getUserChannelProfile,
  getWatchHistory,
  deleteUserAccount,
};
