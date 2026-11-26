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

const registerUser = asyncHandler(async (req, res) => {
  // res.status(200).json({
  //     message:"ok"
  // })
  // console.log(req.files.avatar.length)
  console.log(req.files);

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
  if (
    [username, fullname, email, password].some((field) => field?.trim() === "")
  ) {
    throw new ApiError(400, "All fields are compulsory");
  }

  // check if user already exist : username email
  const existingUser = await User.findOne({
    $or: [{ email }, { username }],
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
    //  just checking how error object looks like !
    //  const error =  new ApiError(400, "Avatar file is must required");
    //  console.log("Error object : ",error);
    //  throw error ;

    throw new ApiError(400, "Avatar file is must required");
  }

  let avatar;
  let coverImage;
  let createdUser;
  try {
    // upload to cloudinary
    avatar = await uploadOnCloudinary(avatarLocalPath);

    if (!avatar?.url || !avatar?.public_id) {
      throw new ApiError(500, " error while uploading thumbnail to cloudinary");
    }

    if (coverImageLocalPath) {
      coverImage = await uploadOnCloudinary(coverImageLocalPath);

      if (!coverImage?.url || !coverImage?.public_id) {
        throw new ApiError(
          500,
          " error while uploading thumbnail to cloudinary"
        );
      }
    }

    // incase database query fails and registeration fails clear uploded documents

    // console.log(avatar);
    // create user object , create entry in db

    const user = await User.create({
      fullname,
      email,
      password,
      username: username.toLowerCase(),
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
      510,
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

  if (!username && !email) {
    throw new ApiError(400, "username or email is required");
  }

  // find the user in database
  const existingUser = await User.findOne({
    $or: [{ username }, { email }],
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
  );

  const option = {
    httpOnly: true,
    secure: true,
  };

  return res
    .status(200)
    .clearCookie("accessToken", option)
    .clearCookie("refreshToken", option)
    .json(new ApiResponse(200, { user }, "user logged out successfully"));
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
      throw new ApiError(401, "refresh toeken is expired or used");
    }

    const { accessToken, newRefreshToken } =
      await generateAccessAndRefreshTokens(user._id);

    const option = {
      httpOnly: true,
      secure: true,
    };

    res
      .status(200)
      .cookie("accessToken", accessToken, option)
      .cookie("refreshToken", newRefreshToken, option)
      .json(
        new ApiResponse(
          200,
          {
            accessToken,
            refreshToken: newRefreshToken,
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

  const user = await User.findById(req.user?._id);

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

  if (!fullname) {
    throw new ApiError(400, "please provide new fullname");
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        fullname,
      },
    },
    {
      returnDocument: "after",
    }
  ).select("-password");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "Fullname changed successfully"));
});

const changeEmail = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new ApiError(400, "please provide new email");
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        email,
      },
    },
    {
      returnDocument: "after",
    }
  ).select("-password");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "email changed successfully"));
});
//  added after changing the avatar or cover image remve the old image using their urls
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
    ).select("-password");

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
    ).select("-password");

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
        isSubscribed:1,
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
};
