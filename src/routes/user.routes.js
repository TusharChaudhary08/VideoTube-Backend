import { Router } from "express";
import {
  registerUser,
  loginUser,
  logOutUser,
  refreshAccessToken,
  changeCurrentPassword,
  changeEmail,
  changeUserAvatar,
  changeUserCoverImage,
  changeFullname,
  getCurrentUser,
  getUserChannelProfile,
  getWatchHistory,
  deleteUserAccount
} from "../controllers/user.controller.js";
import { upload } from "../middlewares/multer.middleware.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";
const router = Router();

router.route("/register").post(
  upload.fields([
    // This middleware handles uploaded files and makes them accessible through req.files.
    {
      name: "avatar",
      maxCount: 1,
    },
    {
      name: "coverImage",
      maxCount: 1,
    },
  ]),
  registerUser
);

router.route("/login").post(loginUser);

// secured routes

router.route("/logout").post(verifyJWT, logOutUser);

router.route("/refresh-token").post(refreshAccessToken);

router.route("/get-current-user").get(verifyJWT,getCurrentUser);

router.route("/change-password").post(verifyJWT, changeCurrentPassword);

router.route("/change-fullname").patch(verifyJWT, changeFullname);

router.route("/change-email").patch(verifyJWT, changeEmail);

router
  .route("/change-avatar")
  .patch(
    verifyJWT, 
    upload.single("avatar"),
    changeUserAvatar
    );

router
  .route("/change-cover-image")
  .patch(
    verifyJWT, 
    upload.single("coverImage"), 
    changeUserCoverImage    
);

router.route("/c/:username").get(verifyJWT, getUserChannelProfile)

router.route("/get-watch-history").get(verifyJWT, getWatchHistory)

router
  .route("/delete-account")
  .delete(verifyJWT, deleteUserAccount);

export default router;
