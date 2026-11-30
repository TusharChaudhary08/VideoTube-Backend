import mongoose, { Schema } from "mongoose";


const videoSchema = new Schema(
  {
    videoFile: {
       url: {
        type: String, // cloudanry url
        required: true,
      },
      publicId: {
        type: String, 
        required: true,
      },
    },
    thumbnail: {
      url: {
        type: String, // cloudanry url
        required: true,
      },
      publicId: {
        type: String, 
        required: true,
      },
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    duration: {
      type: Number, // we will get it from cloudanary
      required: true,
    },
    views: {
      type: Number,
      default: 0,
    },

    isPublished: {
      type: Boolean,
      default: false,
    },

    owner:{
        type: Schema.Types.ObjectId,
        ref:"User"
    }
  },
  { timestamps: true }
);
// for get all videos video controller
videoSchema.index({ isPublished: 1, createdAt: 1, _id: 1 });

videoSchema.index({ isPublished: 1, owner: 1, createdAt: 1, _id: 1 });

// for get channel videos dashboard controller
videoSchema.index({
  owner: 1,
  createdAt: -1,
  _id: -1,
});

export const Video = mongoose.model("Video", videoSchema);
