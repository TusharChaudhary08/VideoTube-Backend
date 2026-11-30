
import mongoose , {Schema}from "mongoose";

const subscriptionSchema = new Schema({
    subscriber:{
        type: Schema.Types.ObjectId,//one who is subscribing the channel
        ref: "User",
        required:true
    },

    channel:{
        type: Schema.Types.ObjectId,// one whos channel user subscribing to
        ref: "User",
        required:true
    }
},{timestamps:true});
//This prevents duplicate subscriptions between the same two users, even if two requests arrive simultaneously.
subscriptionSchema.index(
    { subscriber: 1, channel: 1 },
    { unique: true }
);

subscriptionSchema.index({
  channel: 1,
  createdAt: -1,
  _id: -1,
});

subscriptionSchema.index({
  subscriber: 1,
  createdAt: -1,
  _id: -1,
});



export const Subscription = new mongoose.model("Subscription", subscriptionSchema);