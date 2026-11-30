import mongoose, { Schema } from "mongoose";

const likeSchema = new Schema(
  {
    comment: {
      type: mongoose.Types.ObjectId,
      ref: "Comment",
      
    },

    video: {
      type: mongoose.Types.ObjectId,
      ref: "Video",
    },

    likeBy: {
      type: mongoose.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

// Compound unique index:
// 1. Improves query performance when searching likes using video + likeBy.
// 2. Ensures one user cannot like the same video more than once.
// 3. Prevents duplicate likes caused by concurrent requests (race conditions).
// ascending mean oldest to newest

likeSchema.index(
  { video: 1, likeBy: 1 },
  { unique: true, partialFilterExpression: { video: { $type: "objectId" } } }
);


// Prevent duplicate comment likes
likeSchema.index(
  { comment: 1, likeBy: 1 },
  { unique: true, partialFilterExpression: { comment: { $type: "objectId" } } }
);

likeSchema.index({
  likeBy: 1,
  createdAt: -1,
  _id: -1,
});

export const Like = new mongoose.model("Like", likeSchema);
