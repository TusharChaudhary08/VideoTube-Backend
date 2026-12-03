# VideoTube Backend

A REST API for a video-sharing platform, built with Node.js, Express 5 and MongoDB. Users can upload videos, comment, like, build playlists, subscribe to channels and keep a watch history.

**Author:** Tushar Chaudhary · **License:** ISC

**Contents:** [Quick start](#1-quick-start) · [Conventions](#2-api-conventions) · [Shared objects](#3-shared-objects) · [Users](#41-users) · [Videos](#42-videos) · [Comments](#43-comments) · [Likes](#44-likes) · [Playlists](#45-playlists) · [Subscriptions](#46-subscriptions) · [Dashboard](#47-dashboard) · [Healthcheck](#48-healthcheck) · [Notes](#5-notes-and-deployment)

---

## 1. Quick start

**Stack:** Node.js (ES modules), Express 5, MongoDB + Mongoose 9, JWT, bcrypt, Multer, Cloudinary, node-cron.

**Requirements:** Node.js 20+, a Cloudinary account, and a MongoDB deployment that supports transactions (MongoDB Atlas or any replica set). A standalone local MongoDB does not work for the delete routes.

```bash
git clone <your-repository-url>
cd <project-folder>
npm install
npm run dev      # development (nodemon)
npm start        # production
```

The server prints `server is running in port : 8000` when it is ready.

### Environment variables

Create a `.env` file in the project root. It is listed in `.gitignore`, so never commit it.

| Variable | Description |
|---|---|
| `PORT` | Port to listen on. Defaults to `8000`. |
| `MONGODB_URI` | Connection string **without a database name, trailing slash or `?options`**, for example `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net`. The app appends `/videotube`. |
| `CORS_ORIGIN` | Your frontend address, for example `http://localhost:5173` |
| `ACCESS_TOKEN_SECRET` | Long random string that signs access tokens |
| `ACCESS_TOKEN_EXPIRY` | For example `1d` |
| `REFRESH_TOKEN_SECRET` | A different long random string for refresh tokens |
| `REFRESH_TOKEN_EXPIRY` | For example `10d` |
| `CLOUDINARY_CLOUD_NAME` · `CLOUDINARY_API_KEY` · `CLOUDINARY_API_SECRET` | From the Cloudinary dashboard |

### Project structure

```
src/
├── index.js          # loads env, connects to the database, starts the server
├── app.js            # middleware, routes, 404 and error handler
├── controllers/      # request logic, one file per resource
├── models/           # Mongoose schemas and indexes
├── routes/           # URL to controller mapping
├── middlewares/      # verifyJWT, multer upload
├── utils/            # ApiError, ApiResponse, asyncHandler, cloudinary, cron job
└── db/index.js       # database connection
```

---

## 2. API conventions

**Base URL:** `http://localhost:8000/api/v1`

### Authentication

Every route needs a logged-in user, except **register, login, refresh-token and healthcheck**. Send the access token in one of two ways:

- **Cookie:** login sets `accessToken` and `refreshToken` as `httpOnly`, `secure` cookies.
- **Header:** `Authorization: Bearer <accessToken>` (use this in Postman).

When the access token expires the API answers `401` with `jwt expired`. Call `POST /users/refresh-token` for a new pair.

### Response format

```jsonc
// success
{ "statusCode": 200, "data": { }, "message": "…", "success": true }

// error
{ "success": false, "statusCode": 400, "message": "title is required", "errors": [] }
```

| Status | Meaning |
|---|---|
| `400` | Invalid input: missing or wrong-type field, bad id, bad cursor, wrong file type |
| `401` | Not logged in, or token invalid or expired |
| `403` | Not allowed (for example, someone else's subscriber list) |
| `404` | Not found, or it exists but is not yours |
| `409` | Already exists (duplicate username, email, like or subscription) |
| `500` | Unexpected error. Details are only printed in the server terminal. |

### Ids

All ids are 24-character MongoDB ObjectIds. They are shortened in the examples below (`"665f1a"`). A malformed id returns `400`.

### Cursor pagination

List routes accept `?cursor=<value>&limit=<1-100>` (default limit is `10`) and return `nextCursor` and `hasNextPage`.

1. Send the first request without a cursor.
2. If `hasNextPage` is `true`, send `nextCursor` back as `?cursor=…` for the next page.
3. When `hasNextPage` is `false`, `nextCursor` is `null`.

Keep every other parameter (`query`, `sortBy`, `sortType`, `userId`) identical between pages and never edit the cursor, or you get `400 Invalid pagination cursor`.

### File uploads

Routes with files use `multipart/form-data`. Each file can be up to 100 MB.

| Field | Allowed types |
|---|---|
| `avatar`, `coverImage`, `thumbnail` | JPEG, PNG, WebP, GIF |
| `videoFile` | MP4, WebM, MOV |

### Input limits

| Field | Rule |
|---|---|
| `username` | 3–30 characters: lowercase letters, numbers, underscore |
| `fullname` | 1–50 characters |
| `email` | up to 254 characters, format `name@site.com` |
| `password` | 8–72 characters |
| video `title` / `description` | up to 100 / 5000 characters |
| comment `content` | up to 1000 characters |
| playlist `name` / `description` | up to 100 / 500 characters |
| videos per playlist | up to 100 |

All text fields must be strings and are trimmed. Empty or spaces-only values are rejected.

---

## 3. Shared objects

The examples below refer to these shapes. Fields marked *(id)* are shortened ObjectIds.

**Owner** (a short user profile, used wherever a user is attached)
```json
{ "_id": "665f1a", "username": "tushar", "fullname": "Tushar Chaudhary",
  "avatar": { "url": "https://res.cloudinary.com/…/avatar.jpg", "publicId": "abc123" } }
```

**User** (never contains `password` or `refreshToken`)
```json
{ "_id": "665f1a", "username": "tushar", "email": "tushar@example.com", "fullname": "Tushar Chaudhary",
  "avatar": { "url": "…", "publicId": "…" }, "coverImage": { "url": "…", "publicId": "…" },
  "watchHistory": [], "createdAt": "2026-11-30T09:00:00.000Z", "updatedAt": "2026-11-30T09:00:00.000Z" }
```
`coverImage` is `{ "url": "", "publicId": "" }` when the user has none.

**Video**
```json
{ "_id": "665f2b", "videoFile": { "url": "https://…/video.mp4", "publicId": "…" },
  "thumbnail": { "url": "https://…/thumb.jpg", "publicId": "…" },
  "title": "My first video", "description": "About the video", "duration": 125.4,
  "views": 10, "isPublished": true, "owner": { "…": "Owner, or just an id" },
  "createdAt": "2026-11-30T09:00:00.000Z", "updatedAt": "2026-11-30T09:00:00.000Z" }
```
`duration` is in seconds. Where a route says "Video (short)", `videoFile` is left out.

**Playlist**
```json
{ "_id": "665f3c", "name": "Favourites", "description": "Best videos",
  "videos": ["665f2b"], "owner": { "…": "Owner" }, "createdAt": "…", "updatedAt": "…" }
```
In read routes (`GET /playlist/…`), `videos` holds **published** video summaries instead of ids: `{ _id, title, description, thumbnail, duration, views, owner }`.

---

## 4. Endpoints

Every request below needs authentication unless marked **Public**. Every authenticated route can also return `401`.

### 4.1 Users

Base path: `/users`

#### `POST /users/register` · Public
Create an account. Body is `multipart/form-data`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `username` | text | yes | 3–30, `a-z 0-9 _` (stored lowercase) |
| `fullname` | text | yes | 1–50 |
| `email` | text | yes | valid format, unique |
| `password` | text | yes | 8–72 |
| `avatar` | file | yes | image |
| `coverImage` | file | no | image |

Response `201` — `"User registered successfully"`
```jsonc
{ "statusCode": 201, "data": { /* User */ }, "message": "User registered successfully", "success": true }
```
Errors: `400` validation, `409 User already exist`.

#### `POST /users/login` · Public
Body (JSON): send **`username` or `email`** (or both), plus `password`.

```json
{ "username": "tushar", "password": "mypassword123" }
```

Response `200` — `"User logged in successfully"`. Also sets the `accessToken` and `refreshToken` cookies.
```jsonc
{ "data": { "user": { /* User */ }, "accessToken": "eyJ…", "refreshToken": "eyJ…" } }
```
Errors: `400` missing fields, `404 user does not exist`, `401 incorrect password`.

#### `POST /users/logout`
No body. Clears the cookies and the stored refresh token.
Response `200` — `"user logged out successfully"`, `"data": {}`.

#### `POST /users/refresh-token` · Public
Send the refresh token as the cookie, or in the JSON body: `{ "refreshToken": "eyJ…" }`.
Response `200` — `"Access token refreshed successfully"`
```json
{ "data": { "accessToken": "eyJ…", "refreshToken": "eyJ…" } }
```
Each refresh token works once. Errors: `401` token missing, expired, or already used.

#### `GET /users/get-current-user`
Response `200` — `"current user fetched successfully"`, `data` is a **User**.

#### `POST /users/change-password`
Body (JSON): `{ "oldPassword": "…", "newPassword": "…" }`
`newPassword` must be 8–72 characters and different from `oldPassword`.
Response `200` — `"Password changed successfully"`, `"data": {}`.
Errors: `400 old password is incorrect`, `400` validation.

#### `PATCH /users/change-fullname`
Body (JSON): `{ "fullname": "New Name" }` (1–50 characters)
Response `200` — `"Fullname changed successfully"`, `data` is the updated **User**.

#### `PATCH /users/change-email`
Body (JSON): `{ "email": "new@example.com" }`
Response `200` — `"email changed successfully"`, `data` is the updated **User**.
Errors: `400` invalid format, `409 email already in use`.

#### `PATCH /users/change-avatar`
Body (`multipart/form-data`): `avatar` (image file, required). The old image is deleted from Cloudinary.
Response `200` — `"avatar changed successfully"`, `data` is the updated **User**.

#### `PATCH /users/change-cover-image`
Body (`multipart/form-data`): `coverImage` (image file, required).
Response `200` — `"cover image changed successfully"`, `data` is the updated **User**.

#### `GET /users/c/:username`
Public channel profile of any user.

| Param | Where | Description |
|---|---|---|
| `username` | path | the channel's username |

Response `200` — `"user channel fetched successfully"`
```json
{ "data": { "_id": "665f1a", "username": "tushar", "fullname": "Tushar Chaudhary",
    "avatar": { "url": "…", "publicId": "…" }, "coverImage": { "url": "…", "publicId": "…" },
    "subscriberCount": 12, "channelSubscribedToCount": 4, "isSubscribed": false } }
```
Errors: `404 channel does not exists`.

#### `GET /users/get-watch-history`
Your watched **published** videos, most recent first.
Response `200` — `"watch history fetched successfully"`, `data` is an array of **Video** objects (with `owner` as an Owner) and one extra field, `watchedAt`.
```jsonc
{ "data": [ { /* Video */ "watchedAt": "2026-11-30T09:30:00.000Z" } ] }
```

#### `DELETE /users/delete-account`
Body (JSON): `{ "password": "mypassword123" }`
Permanently deletes your account, videos, comments, likes, playlists, subscriptions and Cloudinary files, and clears the cookies.
Response `200` — `"Account deleted successfully"`, `"data": {}`.
Errors: `400 password is incorrect`.

---

### 4.2 Videos

Base path: `/videos`

#### `GET /videos`
List published videos.

| Query | Type | Default | Description |
|---|---|---|---|
| `cursor` | string | — | from the previous `nextCursor` |
| `limit` | 1–100 | `10` | page size |
| `query` | string | — | searches title and description (up to 100 characters, case-insensitive) |
| `sortBy` | `createdAt` \| `views` \| `title` \| `duration` | `createdAt` | sort field |
| `sortType` | `asc` \| `desc` | `asc` | sort direction |
| `userId` | id | — | only this user's videos |

Response `200` — `"videos fetched successfully"`
```jsonc
{ "data": { "videos": [ /* Video (short), owner is an Owner */ ], "nextCursor": "eyJ…", "hasNextPage": true } }
```

#### `POST /videos`
Upload and publish a video. Body is `multipart/form-data`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `title` | text | yes | 1–100 |
| `description` | text | yes | 1–5000 |
| `videoFile` | file | yes | MP4, WebM or MOV |
| `thumbnail` | file | yes | image |

Response `201` — `"video published successfully"`, `data` is the **Video** with `owner` as an Owner.
Errors: `400` missing field or wrong file type.

#### `GET /videos/:videoId`
Your **own** video, including drafts. Does not count a view. Use it for editing screens.
Response `200` — `"video details fetched successfully"`
```jsonc
{ "data": { "fetchedVideo": { /* Video */ }, "totalLikes": 5, "totalComment": 2 } }
```
Errors: `404 video not found` (also when it belongs to someone else).

#### `GET /videos/watch/:videoId`
Playback. Works for **published** videos of any user. Counts a view and moves the video to the top of your watch history.
Response `200` — `"video fetched for playback successfully"`, same `data` shape as the route above.
Errors: `404 video not found`.

#### `PATCH /videos/:videoId`
Update details. Owner only. Send **at least one** field, as `multipart/form-data` (needed for a thumbnail) or JSON (text only).

| Field | Type | Required | Rules |
|---|---|---|---|
| `title` | text | no | 1–100 |
| `description` | text | no | 1–5000 |
| `thumbnail` | file | no | image. The old thumbnail is deleted. |

Response `200` — `"video details updated successfully"`, `data` is the updated **Video**.
Errors: `400 at least provide one field to update`, `404 video not found or you are not authorized to update it`.

#### `DELETE /videos/:videoId`
Owner only. Also removes the video's likes, comments, playlist entries, watch-history entries and Cloudinary files.
Response `200` — `"video deleted successfully"`, `data` is the deleted **Video**.
Errors: `404 video not found`.

#### `PATCH /videos/toggle/publish/:videoId`
Owner only. Switches between published and draft. No body.
Response `200` — `"publish status changed successfully"`, `data` is the **Video** with the new `isPublished` (`owner` is an id).
Errors: `404 video not found`.

---

### 4.3 Comments

Base path: `/comments`. Comments can only be read and written on **published** videos.

#### `GET /comments/:videoId`
Newest first. Query: `cursor`, `limit`.
Response `200` — `"Comments fetched successfully"`
```json
{ "data": { "comments": [
    { "_id": "665f4d", "content": "Nice video!", "video": "665f2b",
      "owner": { "_id": "665f1a", "username": "tushar", "fullname": "Tushar Chaudhary", "avatar": { "url": "…", "publicId": "…" } },
      "totalCommentLike": 3, "isLiked": true,
      "createdAt": "2026-11-30T09:00:00.000Z", "updatedAt": "2026-11-30T09:00:00.000Z" } ],
  "nextCursor": null, "hasNextPage": false } }
```
Errors: `404 video not found` (missing or unpublished).

#### `POST /comments/:videoId`
Body (JSON): `{ "content": "Nice video!" }` (1–1000 characters)
Response `201` — `"comment added successfully"`, `data` is the comment with `owner` as an Owner.
Errors: `400` empty or too long, `404` video does not exist or is unpublished.

#### `PATCH /comments/c/:commentId`
Owner only. Body (JSON): `{ "content": "Edited text" }` (1–1000 characters)
Response `200` — `"comment updated successfully"`, `data` is the updated comment.
Errors: `404 comment not found or you are not authorized to update it`.

#### `DELETE /comments/c/:commentId`
Owner only. Also deletes the comment's likes.
Response `200` — `"comment deleted successfully"`, `data` is the deleted comment.
Errors: `404 comment not found or you are not authorized to delete it`.

---

### 4.4 Likes

Base path: `/likes`

#### `POST /likes/toggle/v/:videoId`
Likes a published video, or removes your like if you already liked it. No body.
Response `200` — `"video liked successfully"` or `"video unliked successfully"`
```json
{ "data": { "result": { "_id": "665f5e", "video": "665f2b", "likeBy": "665f1a" }, "totalLikes": 6 } }
```
Errors: `404 video not found`.

#### `POST /likes/toggle/c/:commentId`
Same for a comment. No body.
Response `200` — `"comment liked successfully"` or `"comment unliked successfully"`
```json
{ "data": { "result": { "_id": "665f5f", "comment": "665f4d", "likeBy": "665f1a" }, "totalCommentLikes": 4 } }
```
Errors: `404 comment not found`.

#### `GET /likes/videos`
Published videos you liked, most recently liked first. Query: `cursor`, `limit`.
Response `200` — `"all liked videos fetched successfully"`
```jsonc
{ "data": { "likedVideos": [ { "video": { /* _id, title, description, thumbnail, duration, views, owner (Owner), createdAt */ },
                               "likeBy": "665f1a", "updatedAt": "…" } ],
            "totalCount": 1, "nextCursor": null, "hasNextPage": false } }
```

---

### 4.5 Playlists

Base path: `/playlist` (singular).

#### `POST /playlist`
Body (JSON):

| Field | Type | Required | Rules |
|---|---|---|---|
| `name` | text | yes | 1–100 |
| `description` | text | yes | 1–500 |

Response `201` — `"playlist created successfully"`, `data` is the **Playlist** with an empty `videos` array and `owner` as an Owner.

#### `GET /playlist/:playlistId`
Response `200` — `"playlist fetched successfully"`, `data` is one **Playlist** with published video summaries in `videos`.
Errors: `404 Playlist not found`.

#### `GET /playlist/user/:userId`
All playlists of a user.
Response `200` — `"playlist fetched successfully"`, `data` is an **array** of Playlists (an empty array if the user has none).

#### `PATCH /playlist/:playlistId`
Owner only. Body (JSON): `name` and/or `description` (send at least one, same limits as create).
Response `200` — `"playlist details updated successfully"`, `data` is the updated **Playlist**.
Errors: `400 at least provide one field to update`, `404 Playlist not found`.

#### `DELETE /playlist/:playlistId`
Owner only.
Response `200` — `"playlist deleted successfully"`, `data` is the deleted **Playlist**.

#### `PATCH /playlist/add/:videoId/:playlistId`
Owner only. No body. Adds a **published** video to your playlist.
Response `200` — `"video added to playlist successfully"`, `data` is the **Playlist** (`videos` as ids).
Errors: `400 video already exists or playlist limit reached`, `404 video does not exist`, `404 playlist not found`.

#### `PATCH /playlist/remove/:videoId/:playlistId`
Owner only. No body.
Response `200` — `"video removed from playlist successfully"`, `data` is the **Playlist**.
Errors: `404 playlist not found`.

---

### 4.6 Subscriptions

Base path: `/subscriptions`

#### `POST /subscriptions/c/:channelId`
Subscribes you to a channel, or unsubscribes if you already follow it. No body.
Response `200` — `"channel subscribed successfully"` or `"channel unsubscribed successfully"`
```json
{ "data": { "_id": "665f6a",
    "channel":    { "_id": "665f1b", "username": "ali",    "fullname": "Ali Khan",         "avatar": { "url": "…", "publicId": "…" } },
    "subscriber": { "_id": "665f1a", "username": "tushar", "fullname": "Tushar Chaudhary", "avatar": { "url": "…", "publicId": "…" } },
    "createdAt": "2026-11-30T09:00:00.000Z" } }
```
Errors: `400 user cant subscribe his own channel`, `404 channel does not exist`.

#### `GET /subscriptions/c/:channelId`
Subscribers of a channel. **Only your own channel**: `channelId` must be your user id. Query: `cursor`, `limit`.
Response `200` — `"channel subscriber's list fetched successfully"`
```json
{ "data": { "subscribers": [
    { "_id": "665f6a", "createdAt": "2026-11-30T09:00:00.000Z", "subscriberId": "665f1a",
      "username": "tushar", "fullname": "Tushar Chaudhary", "avatar": { "url": "…", "publicId": "…" } } ],
  "totalCount": 1, "nextCursor": null, "hasNextPage": false } }
```
Errors: `403 only the channel owner can view their subscriber's list`.

#### `GET /subscriptions/u/:subscriberId`
Channels you follow. **Only for yourself**: `subscriberId` must be your user id. Query: `cursor`, `limit`.
Response `200` — `"Subscribed channel list fetched successfully"`
```json
{ "data": { "channels": [
    { "_id": "665f6a", "createdAt": "2026-11-30T09:00:00.000Z", "channelId": "665f1b",
      "username": "ali", "fullname": "Ali Khan", "avatar": { "url": "…", "publicId": "…" } } ],
  "totalCount": 1, "nextCursor": null, "hasNextPage": false } }
```
Errors: `403 you can only view your own subscribed channels`.

---

### 4.7 Dashboard

Base path: `/dashboard`. Both routes are about **your own** channel.

#### `GET /dashboard/stats`
Response `200` — `"all the stats fetched successfully"`
```json
{ "data": { "videoStats": { "totalVideos": 8, "totalViews": 340 },
            "subscriberStats": { "totalSubscribers": 12 },
            "likeStats": { "totalLikes": 57 } } }
```
Values are `0` when you have none yet.

#### `GET /dashboard/videos`
All of your videos, **including drafts**, newest first. Query: `cursor`, `limit`.
Response `200` — `"Channel videos fetched successfully"`
```jsonc
{ "data": { "videos": [ /* Video, owner is an Owner */ ], "totalCount": 8, "nextCursor": "eyJ…", "hasNextPage": true } }
```

---

### 4.8 Healthcheck

#### `GET /healthcheck` · Public
Response `200` — `"Server is healthy"`
```json
{ "statusCode": 200, "data": { "status": "OK" }, "message": "Server is healthy", "success": true }
```

---

## 5. Notes and deployment

- **Drafts are private.** An unpublished video appears only in its owner's own routes (`GET /videos/:videoId`, dashboard). Other users can't comment on it, like it, add it to playlists or see it in their lists or history.
- **Watch history cleanup.** A job runs every day at midnight (Asia/Kolkata) and removes history entries older than 30 days.
- **Views** are counted on every call to `/videos/watch/:videoId`, not once per user.
- **Temporary files.** Uploads go to `tmp/` (ignored by git) and are deleted after every request, including failed ones.
- **Cookies** are `httpOnly` and `secure`. Browsers send them over HTTPS and on `localhost`. In Postman, use the Bearer token instead.

**Deploying:** set every variable from the table above in your hosting platform's settings (the `.env` file is not uploaded), use `npm start` as the start command, point `CORS_ORIGIN` at your real frontend, and use a MongoDB deployment that supports transactions, such as Atlas.
