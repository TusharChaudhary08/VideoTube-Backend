
import mongoose , {Schema}from "mongoose";

const subscriptionSchema = new Schema({
    subscriber:{
        type: Schema.Types.ObjectId,//one who is subscribing the channel
        ref: "User"
    },

    channel:{
        type: Schema.Types.ObjectId,// one whos channel user subscribing to
        ref: "User"
    }
},{timestamps:true});




export const Subscription = new mongoose.model("Subscription", subscriptionSchema);