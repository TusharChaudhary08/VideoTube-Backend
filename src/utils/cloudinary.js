import { v2 as cloudinary } from "cloudinary";
import path from "path";
import { ApiError } from "./ApiError.js";
import fs from "fs";

// this configuration runs whenever we import the cloudinary.js in some folder
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const IMAGE_EXTENSIONS = [".jpg", ".png", ".webp", ".gif"];
const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"];

const uploadOnCloudinary = async (localFilePath) => {
  try {
    if (!localFilePath) return null;
    // upload the file on cloudinary


    // pick the type from the extension multer gave the file, so Cloudinary checks the real content
    const ext = path.extname(localFilePath).toLowerCase();
    const resourceType = IMAGE_EXTENSIONS.includes(ext)
      ? "image"
      : VIDEO_EXTENSIONS.includes(ext)
      ? "video"
      : null;



    if (!resourceType) {
      throw new ApiError(400, "unsupported file type");
    }


    const response = await cloudinary.uploader.upload(localFilePath, {
      resource_type: resourceType, // was "auto"
    });

    //file has been uploaded successfully
    // console.log("file has been uploaded successfully in cloudinary", response.url);
    // console.log(response);

     fs.promises.unlink(localFilePath).catch(() => {});
     return { ...response, url: response.secure_url };
  } catch (error) {
    fs.promises.unlink(localFilePath).catch(() => {}); // removes the locally saved file temprory file as the upload operation got failed
    throw error;
  }
};

const deleteFromCloudinary = async (publicId, resourceType = "image") => {
  try {
    if (!publicId) return null;

    return await cloudinary.uploader.destroy(publicId, { resource_type: resourceType});
  } catch (error) {
    console.error("Cloudinary delete failed:", publicId, error.message); // message only visible in terminal 
    return null
    // ignore the error because our main work uploading the new image is already done and error while removing the image is not necessary to throw it will just waste our work which is already acomplished
  }
};


export { uploadOnCloudinary, deleteFromCloudinary };
