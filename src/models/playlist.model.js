import mongoose, { Schema } from "mongoose";

const playlistSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      required: true,
    },

    videos: {
      type: mongoose.Types.ObjectId,
      ref: vidoes,
    },

    owner: {
      type: mongoose.Types.ObjectId,
      ref: user,
    },
  },
  { timestamps: true }
);

export const Playlist = new mongoose.model("Playlist", playlistSchema);
