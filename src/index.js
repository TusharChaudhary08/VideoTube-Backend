import "dotenv/config";
import connectDB from "./db/index.js"
import {app} from "./app.js"
import "./utils/cronJobs.js";

const PORT = process.env.PORT || 8000

connectDB()
.then(()=>{
    app.listen(PORT, ()=>{
        console.log(`server is running in port : ${PORT}`)
    });
})
.catch((err)=>{
    console.log("MongoDB connection failed !!!",err)  // printing the "err" which we get from catch with a message
    process.exit(1)
})

