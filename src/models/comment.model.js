import mongoose, { Schema } from "mongoose";

const commentSchema = new Schema(
  {
    content: {
      type: String,
      required: true,
      maxlength: 1000,
    },

    video: {
      type: mongoose.Types.ObjectId,
      ref: "Video",
    },

    owner: {
      type: mongoose.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

commentSchema.index({
  video: 1,
  createdAt: -1,
  _id: -1,
});


export const Comment = new mongoose.model("Comment", commentSchema);
