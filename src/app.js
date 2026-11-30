import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import fs from "fs";

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true,
  })
);

app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded());
app.use(express.static("public"));
app.use(cookieParser());

// Express 5 leaves req.body undefined when no body is sent, so give it an empty object
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

//routes import
import userRouter from "./routes/user.routes.js";
import videoRouter from "./routes/video.routes.js";
import likeRouter from "./routes/like.routes.js";
import commentRouter from "./routes/comment.routes.js";
import subscriptionRouter from "./routes/subscription.routes.js";
import playlistRouter from "./routes/playlist.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import healthcheckRouter from "./routes/healthcheck.routes.js";

//routes declaration

app.use("/api/v1/users", userRouter);
app.use("/api/v1/videos", videoRouter);
app.use("/api/v1/likes", likeRouter);
app.use("/api/v1/comments", commentRouter);
app.use("/api/v1/subscriptions", subscriptionRouter);
app.use("/api/v1/playlist", playlistRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/healthcheck", healthcheckRouter);

// http://localhost:8000/api/v1/users/register

// unknown URL: send JSON 404 (must come after all routes)
app.use((req, res) => {
  res.status(404).json({
    success: false,
    statusCode: 404,
    message: "route not found",
    errors: [],
  });
});
// centralized error handler for error handling of all the errors
// error handler: must come last and must have exactly 4 parameters
app.use((err, req, res, next) => {
  // delete temp files multer saved, if the request failed
  [req.file, ...Object.values(req.files || {}).flat()]
    .filter(Boolean)
    .forEach((f) => fs.promises.unlink(f.path).catch(() => {}));

  let status = err.statusCode || 500;
  let message = err.message;

  // Handle errors from different stages of the request lifecycle, including
  // middleware, database operations, and controller logic. Identify known errors,
  // assign appropriate HTTP status codes, and hide internal error details from
  // the client when handling unexpected server errors.
  if (err.code === 11000) {
    status = 409;
    message = "Already exists"; // duplicate key (unique index)
  } else if (
    ["ValidationError", "CastError", "MulterError"].includes(err.name) ||
    err.type === "entity.parse.failed" // broken JSON body send by user then
  ) {
    status = 400;
  }

  if (status === 500) {
    console.error(err); // log it for yourself
    message = "Internal server error"; // don't show internals to the client
  }

  res.status(status).json({
    success: false,
    statusCode: status,
    message,
    errors: err.error || [],
  });
});

export { app };
