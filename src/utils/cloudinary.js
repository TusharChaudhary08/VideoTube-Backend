import { v2 as cloudinary } from "cloudinary";

import fs from "fs";

// this configuration runs whenever we import the cloudinary.js in some folder
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECERET,
});

const uploadOnCloudinary = async (localFilePath) => {
  try {
    if (!localFilePath) return null;
    // upload the file on cloudinary
    const response = await cloudinary.uploader.upload(localFilePath, {
      resource_type: "auto",
    });
    //file has been uploaded successfully
    // console.log("file has been uploaded successfully in cloudinary", response.url);
    // console.log(response);

    fs.unlinkSync(localFilePath);
    return response;
  } catch (error) {
    fs.unlinkSync(localFilePath); // removes the locally saved file temprory file as the upload operation got failed
    throw error;
  }
};

const deleteFromCloudinary = async (publicId) => {
  try {
    if (!publicId) return null;

    return await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    // ignore the error because our main work uploading the new image is already done and error while removing the image is not necessary to throw it will just waste our work which is already acomplished
  }
};

export { uploadOnCloudinary, deleteFromCloudinary };
