const path = require("path");
const { exec } = require("child_process");
const { v4: uuidv4 } = require('uuid');
const sanitizeHtml = require('sanitize-html');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const multer = require("multer");
const fs = require("fs").promises;

const {
  ensureDirs,
  formatDuration,
  loadData,
  saveData,
  getHtmlTemplate
} = require("./utils");

const videoDir = path.join(__dirname, "video");
const thumbDir = path.join(__dirname, "thumbnails");
const profilePicDir = path.join(__dirname, "profile_pics");
const metadataFile = path.join(__dirname, "videos.json");
const usersFile = path.join(__dirname, "users.json");
const notificationsFile = path.join(__dirname, "notifications.json");
const saltRounds = 10;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'video') {
      cb(null, videoDir);
    } else if (file.fieldname === 'thumbnail') {
      cb(null, thumbDir);
    } else if (file.fieldname === 'profilePic') {
      cb(null, profilePicDir);
    }
  },
  filename: (req, file, cb) => {
    if (file.fieldname === 'video') {
      const videoId = req.videoId || uuidv4();
      req.videoId = videoId;
      const extension = path.extname(file.originalname);
      cb(null, `${videoId}${extension}`);
    } else if (file.fieldname === 'thumbnail') {
      const videoId = req.videoId || uuidv4();
      req.videoId = videoId;
      cb(null, `${videoId}.jpg`);
    } else if (file.fieldname === 'profilePic') {
      const extension = path.extname(file.originalname);
      req.profilePicFilename = `${req.session.username}${extension}`;
      cb(null, req.profilePicFilename);
    }
  },
});
const upload = multer({ storage });

function configureRoutes(app) {
  // API Endpoints
  app.post("/api/account", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in to perform this action."
      });
    }
    const {
      currentPassword,
      newPassword
    } = req.body;
    const users = await loadData(usersFile);
    const user = users[req.session.username];

    if (!user) {
      return res.status(404).json({
        error: "User not found."
      });
    }

    const isPasswordCorrect = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordCorrect) {
      return res.status(401).json({
        error: "Incorrect current password."
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
    user.password = hashedPassword;
    await saveData(usersFile, users);

    res.json({
      success: true,
      message: "Password updated successfully."
    });
  });

  app.get("/api/notifications", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in to view notifications."
      });
    }
    const notifications = await loadData(notificationsFile);
    const userNotifications = notifications[req.session.username] || [];
    const unreadNotifications = userNotifications.filter(n => !n.read);
    res.json(unreadNotifications);
  });

  app.post("/api/notifications/read", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in."
      });
    }
    const {
      notificationId
    } = req.body;
    const notifications = await loadData(notificationsFile);
    const userNotifications = notifications[req.session.username] || [];
    const notification = userNotifications.find(n => n.id === notificationId);

    if (notification) {
      notification.read = true;
      notifications[req.session.username] = userNotifications;
      await saveData(notificationsFile, notifications);
      res.json({
        success: true
      });
    } else {
      res.status(404).json({
        error: "Notification not found."
      });
    }
  });

  app.post("/api/like", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in to perform this action."
      });
    }

    const {
      videoId
    } = req.body;
    const username = req.session.username;

    const userInteractions = req.session.userInteractions || {};
    if (userInteractions[videoId]) {
      return res.status(400).json({
        error: "You have already reacted to this video."
      });
    }

    const metadata = await loadData(metadataFile);
    if (!metadata[videoId]) {
      return res.status(404).json({
        error: "Video not found."
      });
    }

    metadata[videoId].likes = (metadata[videoId].likes || 0) + 1;
    await saveData(metadataFile, metadata);

    userInteractions[videoId] = "liked";
    req.session.userInteractions = userInteractions;

    res.json({
      likes: metadata[videoId].likes,
      dislikes: metadata[videoId].dislikes,
      interaction: "liked"
    });
  });

  app.post("/api/dislike", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in to perform this action."
      });
    }

    const {
      videoId
    } = req.body;
    const username = req.session.username;

    const userInteractions = req.session.userInteractions || {};
    if (userInteractions[videoId]) {
      return res.status(400).json({
        error: "You have already reacted to this video."
      });
    }

    const metadata = await loadData(metadataFile);
    if (!metadata[videoId]) {
      return res.status(404).json({
        error: "Video not found."
      });
    }

    metadata[videoId].dislikes = (metadata[videoId].dislikes || 0) + 1;
    await saveData(metadataFile, metadata);

    userInteractions[videoId] = "disliked";
    req.session.userInteractions = userInteractions;

    res.json({
      likes: metadata[videoId].likes,
      dislikes: metadata[videoId].dislikes,
      interaction: "disliked"
    });
  });

  app.post("/api/follow", async (req, res) => {
    if (!req.session.username) {
      return res.status(401).json({
        error: "You must be logged in to perform this action."
      });
    }
    const followerUsername = req.session.username;
    const {
      targetUsername
    } = req.body;

    if (followerUsername === targetUsername) {
      return res.status(400).json({
        error: "You cannot follow yourself."
      });
    }

    const users = await loadData(usersFile);
    if (!users[targetUsername]) {
      return res.status(404).json({
        error: "Target user not found."
      });
    }

    let action = 'followed';
    let followerList = users[targetUsername].followers || [];
    let followingList = users[followerUsername].following || [];

    if (followingList.includes(targetUsername)) {
      followingList = followingList.filter(u => u !== targetUsername);
      followerList = followerList.filter(u => u !== followerUsername);
      action = 'unfollowed';
    } else {
      followingList.push(targetUsername);
      followerList.push(followerUsername);
      action = 'followed';
      const notifications = await loadData(notificationsFile);
      const userNotifications = notifications[targetUsername] || [];
      const notification = {
        id: uuidv4(),
        message: `${followerUsername} started following you.`,
        link: `/profile/${followerUsername}`,
        timestamp: new Date().toISOString(),
        read: false,
      };
      userNotifications.push(notification);
      notifications[targetUsername] = userNotifications;
      await saveData(notificationsFile, notifications);
    }

    users[targetUsername].followers = followerList;
    users[followerUsername].following = followingList;

    await saveData(usersFile, users);
    res.json({
      followers: followerList.length,
      following: followingList.length,
      action
    });
  });

  app.post("/api/upload-profile-picture", upload.single('profilePic'), async (req, res) => {
    if (!req.session.username) {
      return res.status(401).send("You must be logged in to perform this action.");
    }
    if (!req.file) {
      return res.status(400).send("No file uploaded.");
    }

    const tempFilePath = req.file.path;
    const finalFilename = req.profilePicFilename;
    const finalFilePath = path.join(profilePicDir, finalFilename);

    try {
      await sharp(tempFilePath)
        .resize(200, 200, {
          fit: sharp.fit.cover,
          position: sharp.strategy.entropy
        })
        .toFile(finalFilePath);
      await fs.unlink(tempFilePath).catch(err => console.error("Failed to delete temp file:", err));
      const users = await loadData(usersFile);
      if (!users[req.session.username]) {
        return res.status(404).send("User not found.");
      }
      const oldPic = users[req.session.username].profilePic;
      if (oldPic && oldPic !== finalFilename) {
        await fs.unlink(path.join(profilePicDir, oldPic)).catch(err => console.error("Failed to delete old profile pic:", err));
      }
      users[req.session.username].profilePic = finalFilename;
      await saveData(usersFile, users);
      res.redirect("/account");
    } catch (err) {
      console.error("Profile picture upload failed:", err);
      res.status(500).send("Failed to upload profile picture.");
    }
  });

  app.post("/upload", upload.fields([{
    name: 'video',
    maxCount: 1
  }, {
    name: 'thumbnail',
    maxCount: 1
  }]), async (req, res) => {
    if (!req.session.username) {
      return res.status(401).send("You must be logged in to perform this action.");
    }
    const {
      title,
      description
    } = req.body;
    const videoFile = req.files['video'] ? req.files['video'][0] : null;
    const thumbnailFile = req.files['thumbnail'] ? req.files['thumbnail'][0] : null;
    if (!videoFile || !title || !description) {
      return res.status(400).send("All fields are required: title, description, and video file.");
    }
    const videoId = req.videoId;
    const extension = path.extname(videoFile.originalname);
    const videoPath = path.join(videoDir, `${videoId}${extension}`);
    const thumbPath = path.join(thumbDir, `${videoId}.jpg`);
    const sanitizedTitle = sanitizeHtml(title);
    const sanitizedDescription = sanitizeHtml(description);
    const processVideo = async (thumbnailReady) => {
      exec(`ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`, async (err, stdout) => {
        if (err) {
          console.error("Duration extraction failed:", err);
          await fs.unlink(videoPath).catch(err => console.error("Failed to delete video:", err));
          if (!thumbnailReady) await fs.unlink(thumbPath).catch(err => console.error("Failed to delete thumbnail:", err));
          return res.status(500).send("Failed to extract video duration.");
        }
        const durationSeconds = parseFloat(stdout);
        const formattedDuration = formatDuration(durationSeconds);
        console.log("Duration extracted:", formattedDuration);
        const metadata = await loadData(metadataFile);
        metadata[videoId] = {
          originalName: videoFile.originalname,
          title: sanitizedTitle,
          description: sanitizedDescription,
          uploader: req.session.username,
          uploadDate: new Date().toISOString().split('T')[0],
          views: 0,
          duration: formattedDuration,
          likes: 0,
          dislikes: 0,
        };
        await saveData(metadataFile, metadata);
        // Notify followers
        const users = await loadData(usersFile);
        const notifications = await loadData(notificationsFile);
        const uploaderUsername = req.session.username;
        const uploaderFollowers = Object.keys(users).filter(userKey => (users[userKey].following || []).includes(uploaderUsername));
        uploaderFollowers.forEach(followerUsername => {
          const userNotifications = notifications[followerUsername] || [];
          const notification = {
            id: uuidv4(),
            message: `${uploaderUsername} has uploaded a new video: "${sanitizedTitle}".`,
            link: `/watch?id=${videoId}`,
            timestamp: new Date().toISOString(),
            read: false,
          };
          userNotifications.push(notification);
          notifications[followerUsername] = userNotifications;
        });
        await saveData(notificationsFile, notifications);
        res.redirect("/");
      });
    };
    if (thumbnailFile) {
      console.log("Custom thumbnail uploaded:", thumbPath);
      await processVideo(true);
    } else {
      exec(`ffmpeg -y -i "${videoPath}" -ss 00:00:01 -vframes 1 -vf "scale=320:180:force_original_aspect_ratio=increase,crop=320:180" "${thumbPath}"`, async (err) => {
        if (err) {
          console.error("Thumbnail generation failed:", err);
          await fs.unlink(videoPath).catch(err => console.error("Failed to delete video:", err));
          return res.status(500).send("Failed to create thumbnail.");
        }
        console.log("Thumbnail created:", thumbPath);
        await processVideo(false);
      });
    }
  });

  // HTML Page Routes
  app.get("/", async (req, res) => {
    const metadata = await loadData(metadataFile);
    const users = await loadData(usersFile);
    const videos = Object.keys(metadata).sort((a, b) => {
      return new Date(metadata[b].uploadDate) - new Date(metadata[a].uploadDate);
    });
    const user = req.session.username ? users[req.session.username] : null;
    const videoCards = videos
      .map((id) => {
        const meta = metadata[id];
        const videoDuration = meta.duration || '00:00';
        return `
 <a href="/watch?id=${id}" class="video-card relative block overflow-hidden">
 <img src="/thumbnails/${id}.jpg" alt="Video Thumbnail" class="w-full aspect-video object-cover border-b-2 border-[var(--secondary-accent)]" onerror="this.onerror=null;this.src='https://placehold.co/210x118/2b2b2b/D6D6D6?text=NO THUMB';" />
 <span class="absolute bottom-16 right-2 text-white bg-black bg-opacity-70 text-xs font-semibold px-1 py-0.5 rounded-sm">${videoDuration}</span>
 <div class="p-2">
 <div class="text-sm font-semibold text-[var(--accent-color)] mb-1 truncate">${meta.title}</div>
 <p class="text-xs text-[var(--text-color)]">${meta.uploader}</p>
 <p class="text-xs text-[var(--text-color)]">${meta.views} views &bull; ${meta.uploadDate}</p>
 </div>
 </a>`;
      })
      .join("");
    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <h2 class="text-xl font-bold mb-4 text-[var(--accent-color)]">Featured Videos</h2>
 <div class="video-grid">
 ${videoCards || `<p class="text-[var(--text-color)]">No videos found.</p>`}
 </div>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", "Zloinko - Home", req.session.username, user?.profilePic, null, "", "", "home"));
  });

  app.get("/trending", async (req, res) => {
    const metadata = await loadData(metadataFile);
    const users = await loadData(usersFile);
    const videos = Object.keys(metadata).sort((a, b) => {
      return (metadata[b].views || 0) - (metadata[a].views || 0);
    });
    const user = req.session.username ? users[req.session.username] : null;
    const videoCards = videos
      .map((id) => {
        const meta = metadata[id];
        const videoDuration = meta.duration || '00:00';
        return `
 <a href="/watch?id=${id}" class="video-card relative block overflow-hidden">
 <img src="/thumbnails/${id}.jpg" alt="Video Thumbnail" class="w-full aspect-video object-cover border-b-2 border-[var(--secondary-accent)]" onerror="this.onerror=null;this.src='https://placehold.co/210x118/2b2b2b/D6D6D6?text=NO THUMB';" />
 <span class="absolute bottom-16 right-2 text-white bg-black bg-opacity-70 text-xs font-semibold px-1 py-0.5 rounded-sm">${videoDuration}</span>
 <div class="p-2">
 <div class="text-sm font-semibold text-[var(--accent-color)] mb-1 truncate">${meta.title}</div>
 <p class="text-xs text-[var(--text-color)]">${meta.uploader}</p>
 <p class="text-xs text-[var(--text-color)]">${meta.views} views &bull; ${meta.uploadDate}</p>
 </div>
 </a>`;
      })
      .join("");
    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <h2 class="text-xl font-bold mb-4 text-[var(--accent-color)]">Trending Videos</h2>
 <div class="video-grid">
 ${videoCards || `<p class="text-[var(--text-color)]">No trending videos found.</p>`}
 </div>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", "Zloinko - Trending", req.session.username, user?.profilePic, null, "", "", "trending"));
  });

  app.get("/new", async (req, res) => {
    const metadata = await loadData(metadataFile);
    const users = await loadData(usersFile);
    const videos = Object.keys(metadata).sort((a, b) => {
      return new Date(metadata[b].uploadDate) - new Date(metadata[a].uploadDate);
    });
    const user = req.session.username ? users[req.session.username] : null;
    const videoCards = videos
      .map((id) => {
        const meta = metadata[id];
        const videoDuration = meta.duration || '00:00';
        return `
 <a href="/watch?id=${id}" class="video-card relative block overflow-hidden">
 <img src="/thumbnails/${id}.jpg" alt="Video Thumbnail" class="w-full aspect-video object-cover border-b-2 border-[var(--secondary-accent)]" onerror="this.onerror=null;this.src='https://placehold.co/210x118/2b2b2b/D6D6D6?text=NO THUMB';" />
 <span class="absolute bottom-16 right-2 text-white bg-black bg-opacity-70 text-xs font-semibold px-1 py-0.5 rounded-sm">${videoDuration}</span>
 <div class="p-2">
 <div class="text-sm font-semibold text-[var(--accent-color)] mb-1 truncate">${meta.title}</div>
 <p class="text-xs text-[var(--text-color)]">${meta.uploader}</p>
 <p class="text-xs text-[var(--text-color)]">${meta.views} views &bull; ${meta.uploadDate}</p>
 </div>
 </a>`;
      })
      .join("");
    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <h2 class="text-xl font-bold mb-4 text-[var(--accent-color)]">New Videos</h2>
 <div class="video-grid">
 ${videoCards || `<p class="text-[var(--text-color)]">No new videos found.</p>`}
 </div>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", "Zloinko - New", req.session.username, user?.profilePic, null, "", "", "new"));
  });

  app.get("/watch", async (req, res) => {
    const {
      id
    } = req.query;
    if (!id) {
      return res.redirect("/");
    }

    const metadata = await loadData(metadataFile);
    const video = metadata[id];

    if (!video) {
      const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16 text-center">
 <h1 class="text-2xl font-bold text-[var(--accent-color)] mb-4">Video Not Found</h1>
 <p>The video you are looking for does not exist.</p>
 <a href="/" class="home-btn mt-6 py-2 px-4 inline-block">Go to Home</a>
 </div>
 `;
      return res.status(404).send(getHtmlTemplate(bodyContent));
    }

    const users = await loadData(usersFile);
    const user = req.session.username ? users[req.session.username] : null;
    const uploader = users[video.uploader];

    video.views = (video.views || 0) + 1;
    await saveData(metadataFile, metadata);

    const userInteraction = req.session.userInteractions ? req.session.userInteractions[id] : null;
    const isFollowing = user ? (user.following || []).includes(video.uploader) : false;
    const uploaderProfilePic = uploader ? (uploader.profilePic ? `/profile_pics/${uploader.profilePic}` : `https://placehold.co/32x32/2b2b2b/D6D6D6?text=U`) : `https://placehold.co/32x32/2b2b2b/D6D6D6?text=U`;
    const followButton = req.session.username && req.session.username !== video.uploader ? `
 <button data-uploader="${video.uploader}" class="follow-btn ${isFollowing ? 'unfollow' : ''} text-white font-bold py-1 px-3 text-sm rounded-md ml-4">
 ${isFollowing ? 'Unfollow' : 'Follow'}
 </button>
 ` : '';

    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <div class="flex flex-col lg:flex-row gap-6">
 <div class="lg:w-3/4">
 <div class="video-container aspect-video w-full mb-4 rounded-lg overflow-hidden">
 <video id="videoPlayer" src="/video/${id}.mp4" controls class="w-full h-full"></video>
 </div>
 <div class="video-info-box p-4 rounded-lg">
 <h1 class="text-2xl font-bold text-[var(--accent-color)] mb-2">${video.title}</h1>
 <p class="text-sm text-[var(--text-color)] mb-4">${video.views} views &bull; Uploaded on ${video.uploadDate}</p>
 <div class="flex items-center justify-between mb-4">
 <div class="flex items-center">
 <img src="${uploaderProfilePic}" alt="Uploader Profile Pic" class="w-8 h-8 rounded-full mr-2 object-cover"/>
 <a href="/profile/${video.uploader}" class="text-sm font-semibold hover:text-[var(--accent-color)]">${video.uploader}</a>
 ${followButton}
 </div>
 <div class="flex items-center gap-2">
 <button id="likeBtn" data-video-id="${id}" class="like-btn px-3 py-1 bg-green-500 rounded-full text-white font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed">
 <i class="fas fa-thumbs-up"></i> <span id="likeCount">${video.likes || 0}</span>
 </button>
 <button id="dislikeBtn" data-video-id="${id}" class="dislike-btn px-3 py-1 bg-red-500 rounded-full text-white font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed">
 <i class="fas fa-thumbs-down"></i> <span id="dislikeCount">${video.dislikes || 0}</span>
 </button>
 </div>
 </div>
 <div class="bg-[var(--bg-color)] p-3 rounded-md text-sm">
 <p>${video.description}</p>
 </div>
 </div>
 </div>
 <div class="lg:w-1/4">
 <div class="playlist-box p-4 rounded-lg">
 <h3 class="text-lg font-bold text-[var(--accent-color)] mb-4">Related Videos</h3>
 <p class="text-sm text-gray-400">Related video suggestions will appear here.</p>
 </div>
 </div>
 </div>
 </div>
 <script>
 document.addEventListener('DOMContentLoaded', () => {
 const likeBtn = document.getElementById('likeBtn');
 const dislikeBtn = document.getElementById('dislikeBtn');
 const likeCountSpan = document.getElementById('likeCount');
 const dislikeCountSpan = document.getElementById('dislikeCount');
 const loginModal = document.getElementById('loginModal');
 const redirectUrl = window.location.pathname + window.location.search;
 const loginModalRedirect = loginModal.querySelector('a[href^="/login"]');
 if (loginModalRedirect) {
 loginModalRedirect.href = \`/login?redirect_to=\${encodeURIComponent(redirectUrl)}\`;
 }
 const userInteractionStatus = "${userInteraction}";
 if (userInteractionStatus === "liked") {
 likeBtn.classList.add('disabled');
 likeBtn.disabled = true;
 } else if (userInteractionStatus === "disliked") {
 dislikeBtn.classList.add('disabled');
 dislikeBtn.disabled = true;
 }
 async function handleReaction(action) {
 if (!likeBtn || !dislikeBtn) return;
 if (likeBtn.disabled || dislikeBtn.disabled) return;
 if (!"${req.session.username}") {
 loginModal.classList.remove('hidden');
 return;
 }
 const videoId = likeBtn.dataset.videoId;
 try {
 const response = await fetch(\`/api/\${action}\`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ videoId })
 });
 const data = await response.json();
 if (response.ok) {
 likeCountSpan.textContent = data.likes;
 dislikeCountSpan.textContent = data.dislikes;
 if (action === 'like') {
 likeBtn.classList.add('disabled');
 likeBtn.disabled = true;
 dislikeBtn.classList.add('disabled');
 dislikeBtn.disabled = true;
 } else {
 dislikeBtn.classList.add('disabled');
 dislikeBtn.disabled = true;
 likeBtn.classList.add('disabled');
 likeBtn.disabled = true;
 }
 } else {
 console.error('Reaction failed:', data.error);
 alert(data.error);
 }
 } catch (error) {
 console.error('Error during reaction:', error);
 alert('An error occurred. Please try again.');
 }
 }
 if(likeBtn) likeBtn.addEventListener('click', () => handleReaction('like'));
 if(dislikeBtn) dislikeBtn.addEventListener('click', () => handleReaction('dislike'));
 const followBtn = document.querySelector('.follow-btn');
 if(followBtn) {
 followBtn.addEventListener('click', async (e) => {
 e.preventDefault();
 if (!"${req.session.username}") {
 loginModal.classList.remove('hidden');
 return;
 }
 const targetUsername = followBtn.dataset.uploader;
 try {
 const response = await fetch('/api/follow', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ targetUsername })
 });
 const data = await response.json();
 if (response.ok) {
 if (data.action === 'unfollowed') {
 followBtn.textContent = 'Follow';
 followBtn.classList.remove('unfollow');
 } else {
 followBtn.textContent = 'Unfollow';
 followBtn.classList.add('unfollow');
 }
 } else {
 alert(data.error);
 }
 } catch (error) {
 console.error('Error following user:', error);
 alert('An error occurred. Please try again.');
 }
 });
 }
 });
 </script>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", video.title, req.session.username, user?.profilePic, userInteraction, req.originalUrl));
  });

  app.get("/results", async (req, res) => {
    const {
      search
    } = req.query;
    const metadata = await loadData(metadataFile);
    const users = await loadData(usersFile);
    const user = req.session.username ? users[req.session.username] : null;

    const query = search ? search.toLowerCase() : "";
    const filteredVideos = Object.keys(metadata).filter((id) => {
      const video = metadata[id];
      return video.title.toLowerCase().includes(query) || video.uploader.toLowerCase().includes(query);
    });

    const videoCards = filteredVideos
      .map((id) => {
        const meta = metadata[id];
        const videoDuration = meta.duration || '00:00';
        return `
 <a href="/watch?id=${id}" class="video-card relative block overflow-hidden">
 <img src="/thumbnails/${id}.jpg" alt="Video Thumbnail" class="w-full aspect-video object-cover border-b-2 border-[var(--secondary-accent)]" onerror="this.onerror=null;this.src='https://placehold.co/210x118/2b2b2b/D6D6D6?text=NO THUMB';" />
 <span class="absolute bottom-16 right-2 text-white bg-black bg-opacity-70 text-xs font-semibold px-1 py-0.5 rounded-sm">${videoDuration}</span>
 <div class="p-2">
 <div class="text-sm font-semibold text-[var(--accent-color)] mb-1 truncate">${meta.title}</div>
 <p class="text-xs text-[var(--text-color)]">${meta.uploader}</p>
 <p class="text-xs text-[var(--text-color)]">${meta.views} views &bull; ${meta.uploadDate}</p>
 </div>
 </a>`;
      })
      .join("");

    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <h2 class="text-xl font-bold mb-4 text-[var(--accent-color)]">Search Results for "${search}"</h2>
 <div class="video-grid">
 ${videoCards || `<p class="text-[var(--text-color)]">No videos found for "${search}".</p>`}
 </div>
 </div>
 `;

    res.send(getHtmlTemplate(bodyContent, true, search, `Search results for "${search}"`, req.session.username, user?.profilePic, null, "", "", "results"));
  });

  app.get("/login", (req, res) => {
    const {
      redirect_to
    } = req.query;
    const bodyContent = `
 <div class="w-full max-w-md form-container p-8 rounded-lg">
 <h2 class="text-2xl font-bold mb-6 text-center text-[var(--accent-color)]">Login</h2>
 <form action="/login" method="POST">
 <div class="mb-4">
 <label for="username" class="block text-sm font-bold mb-2">Username</label>
 <input type="text" id="username" name="username" class="form-input w-full p-2" required />
 </div>
 <div class="mb-6">
 <label for="password" class="block text-sm font-bold mb-2">Password</label>
 <input type="password" id="password" name="password" class="form-input w-full p-2" required />
 </div>
 ${redirect_to ? `<input type="hidden" name="redirect_to" value="${redirect_to}" />` : ''}
 <button type="submit" class="form-button w-full py-2 px-4">Login</button>
 <p class="text-center text-sm mt-4">Don't have an account? <a href="/signup" class="text-[var(--accent-color)] hover:underline">Sign up here</a></p>
 </form>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, false, "", "Zloinko - Login", req.session.username, null, null, redirect_to));
  });

  app.post("/login", async (req, res) => {
    const {
      username,
      password,
      redirect_to
    } = req.body;
    const sanitizedUsername = sanitizeHtml(username);
    const users = await loadData(usersFile);
    const user = users[sanitizedUsername];

    if (user && await bcrypt.compare(password, user.password)) {
      req.session.username = sanitizedUsername;
      req.session.userInteractions = {};
      const redirect = redirect_to || '/';
      res.redirect(redirect);
    } else {
      const bodyContent = `
 <div class="w-full max-w-md form-container p-8 rounded-lg text-center">
 <h2 class="text-2xl font-bold mb-6 text-[var(--accent-color)]">Login Failed</h2>
 <p class="mb-4">Invalid username or password.</p>
 <a href="/login" class="form-button py-2 px-4">Try Again</a>
 </div>
 `;
      res.status(401).send(getHtmlTemplate(bodyContent, false, "", "Login Failed", null, null, null, redirect_to));
    }
  });

  app.get("/signup", (req, res) => {
    const bodyContent = `
 <div class="w-full max-w-md form-container p-8 rounded-lg">
 <h2 class="text-2xl font-bold mb-6 text-center text-[var(--accent-color)]">Sign Up</h2>
 <form action="/signup" method="POST">
 <div class="mb-4">
 <label for="username" class="block text-sm font-bold mb-2">Username</label>
 <input type="text" id="username" name="username" class="form-input w-full p-2" required />
 </div>
 <div class="mb-6">
 <label for="password" class="block text-sm font-bold mb-2">Password</label>
 <input type="password" id="password" name="password" class="form-input w-full p-2" required />
 </div>
 <button type="submit" class="form-button w-full py-2 px-4">Sign Up</button>
 <p class="text-center text-sm mt-4">Already have an account? <a href="/login" class="text-[var(--accent-color)] hover:underline">Log in here</a></p>
 </form>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, false, "", "Zloinko - Sign Up"));
  });

  app.post("/signup", async (req, res) => {
    const {
      username,
      password
    } = req.body;
    const sanitizedUsername = sanitizeHtml(username);
    const users = await loadData(usersFile);

    if (users[sanitizedUsername]) {
      const bodyContent = `
 <div class="w-full max-w-md form-container p-8 rounded-lg text-center">
 <h2 class="text-2xl font-bold mb-6 text-[var(--accent-color)]">Signup Failed</h2>
 <p class="mb-4">Username "${sanitizedUsername}" already exists.</p>
 <a href="/signup" class="form-button py-2 px-4">Try Again</a>
 </div>
 `;
      return res.status(409).send(getHtmlTemplate(bodyContent, false, "", "Signup Failed"));
    }

    const hashedPassword = await bcrypt.hash(password, saltRounds);
    users[sanitizedUsername] = {
      password: hashedPassword,
      profilePic: null,
      followers: [],
      following: [],
    };
    await saveData(usersFile, users);
    req.session.username = sanitizedUsername;
    res.redirect("/");
  });

  app.get("/upload-page", (req, res) => {
    if (!req.session.username) {
      return res.redirect(`/login?redirect_to=/upload-page`);
    }

    const bodyContent = `
 <div class="container max-w-3xl mx-auto pt-16">
 <div class="form-container p-8 rounded-lg">
 <h2 class="text-2xl font-bold mb-6 text-center text-[var(--accent-color)]">Upload Video</h2>
 <form id="uploadForm" action="/upload" method="POST" enctype="multipart/form-data">
 <div class="mb-4">
 <label for="title" class="block text-sm font-bold mb-2">Video Title</label>
 <input type="text" id="title" name="title" class="form-input w-full p-2" required />
 </div>
 <div class="mb-4">
 <label for="description" class="block text-sm font-bold mb-2">Description</label>
 <textarea id="description" name="description" rows="4" class="form-input w-full p-2" required></textarea>
 </div>
 <div class="mb-4">
 <label for="video" class="block text-sm font-bold mb-2">Video File</label>
 <input type="file" id="video" name="video" class="form-input w-full p-2" accept="video/mp4" required />
 </div>
 <div class="mb-6">
 <label for="thumbnail" class="block text-sm font-bold mb-2">Custom Thumbnail (Optional)</label>
 <input type="file" id="thumbnail" name="thumbnail" class="form-input w-full p-2" accept="image/jpeg, image/png" />
 </div>
 <button type="submit" class="form-button w-full py-2 px-4">Upload</button>
 </form>
 </div>
 </div>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", "Zloinko - Upload", req.session.username));
  });

  app.get("/account", async (req, res) => {
    if (!req.session.username) {
      return res.redirect("/login?redirect_to=/account");
    }

    const users = await loadData(usersFile);
    const user = users[req.session.username];
    const userProfilePic = user.profilePic;
    const profilePicUrl = userProfilePic ? `/profile_pics/${userProfilePic}` : `https://placehold.co/150x150/2b2b2b/D6D6D6?text=U`;

    const bodyContent = `
 <div class="container max-w-3xl mx-auto pt-16">
 <div class="form-container p-8 rounded-lg text-center">
 <h2 class="text-2xl font-bold mb-6 text-[var(--accent-color)]">Account Settings</h2>
 <div class="flex flex-col items-center mb-6">
 <img src="${profilePicUrl}" alt="Profile Picture" class="w-32 h-32 rounded-full mb-4 object-cover border-4 border-[var(--secondary-accent)]" />
 <form action="/api/upload-profile-picture" method="POST" enctype="multipart/form-data" class="flex flex-col items-center">
 <input type="file" name="profilePic" id="profilePicInput" class="form-input mb-2" accept="image/*" required />
 <button type="submit" class="form-button py-2 px-4">Change Profile Picture</button>
 </form>
 </div>
 <hr class="border-gray-500 my-6" />
 <h3 class="text-xl font-bold mb-4 text-[var(--accent-color)]">Change Password</h3>
 <form id="passwordChangeForm" class="flex flex-col items-center">
 <div class="w-full mb-4">
 <label for="currentPassword" class="block text-sm font-bold mb-2 text-left">Current Password</label>
 <input type="password" id="currentPassword" name="currentPassword" class="form-input w-full p-2" required />
 </div>
 <div class="w-full mb-4">
 <label for="newPassword" class="block text-sm font-bold mb-2 text-left">New Password</label>
 <input type="password" id="newPassword" name="newPassword" class="form-input w-full p-2" required />
 </div>
 <button type="submit" class="form-button py-2 px-4 w-full">Update Password</button>
 </form>
 </div>
 </div>
 <script>
 document.getElementById('passwordChangeForm').addEventListener('submit', async (e) => {
 e.preventDefault();
 const currentPassword = document.getElementById('currentPassword').value;
 const newPassword = document.getElementById('newPassword').value;
 const messageBox = document.getElementById('success-message');

 try {
 const response = await fetch('/api/account', {
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 },
 body: JSON.stringify({ currentPassword, newPassword }),
 });

 const data = await response.json();
 if (response.ok) {
 messageBox.textContent = data.message;
 messageBox.classList.remove('hidden');
 messageBox.classList.add('show');
 setTimeout(() => {
 messageBox.classList.remove('show');
 setTimeout(() => messageBox.classList.add('hidden'), 500);
 }, 3000);
 e.target.reset();
 } else {
 alert(data.error);
 }
 } catch (error) {
 console.error('Error:', error);
 alert('An error occurred. Please try again.');
 }
 });
 </script>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", "Account Settings", req.session.username, user?.profilePic));
  });

  app.get("/profile/:username", async (req, res) => {
    const {
      username
    } = req.params;
    const users = await loadData(usersFile);
    const profileUser = users[username];

    if (!profileUser) {
      const bodyContent = `<div class="container max-w-7xl mx-auto pt-16 text-center"><h1 class="text-2xl font-bold text-[var(--accent-color)] mb-4">User Not Found</h1><p>The user you are looking for does not exist.</p><a href="/" class="home-btn mt-6 py-2 px-4 inline-block">Go to Home</a></div>`;
      return res.status(404).send(getHtmlTemplate(bodyContent));
    }

    const metadata = await loadData(metadataFile);
    const user = req.session.username ? users[req.session.username] : null;
    const isFollowing = user ? (user.following || []).includes(username) : false;
    const profilePicUrl = profileUser.profilePic ? `/profile_pics/${profileUser.profilePic}` : `https://placehold.co/150x150/2b2b2b/D6D6D6?text=U`;

    const userVideos = Object.values(metadata).filter(video => video.uploader === username);
    const videoCards = userVideos.length > 0 ?
      userVideos.map((meta, id) => {
        const videoDuration = meta.duration || '00:00';
        return `
 <a href="/watch?id=${Object.keys(metadata).find(key => metadata[key] === meta)}" class="video-card relative block overflow-hidden">
 <img src="/thumbnails/${Object.keys(metadata).find(key => metadata[key] === meta)}.jpg" alt="Video Thumbnail" class="w-full aspect-video object-cover border-b-2 border-[var(--secondary-accent)]" onerror="this.onerror=null;this.src='https://placehold.co/210x118/2b2b2b/D6D6D6?text=NO THUMB';" />
 <span class="absolute bottom-16 right-2 text-white bg-black bg-opacity-70 text-xs font-semibold px-1 py-0.5 rounded-sm">${videoDuration}</span>
 <div class="p-2">
 <div class="text-sm font-semibold text-[var(--accent-color)] mb-1 truncate">${meta.title}</div>
 <p class="text-xs text-[var(--text-color)]">${meta.uploader}</p>
 <p class="text-xs text-[var(--text-color)]">${meta.views} views &bull; ${meta.uploadDate}</p>
 </div>
 </a>`;
      }).join("") :
      `<p class="text-[var(--text-color)]">This user has not uploaded any videos yet.</p>`;

    const followButton = req.session.username && req.session.username !== username ? `
 <button data-uploader="${username}" class="follow-btn ${isFollowing ? 'unfollow' : ''} text-white font-bold py-2 px-4 rounded-md">
 ${isFollowing ? 'Unfollow' : 'Follow'}
 </button>
 ` : '';

    const bodyContent = `
 <div class="container max-w-7xl mx-auto pt-16">
 <div class="flex flex-col md:flex-row items-center md:items-start p-6 bg-[var(--card-bg)] rounded-lg shadow-lg mb-6">
 <img src="${profilePicUrl}" alt="Profile Picture" class="w-32 h-32 rounded-full mb-4 md:mb-0 md:mr-6 object-cover border-4 border-[var(--secondary-accent)]" />
 <div class="text-center md:text-left flex-grow">
 <h1 class="text-3xl font-bold text-[var(--accent-color)]">${username}</h1>
 <p class="text-sm mt-1">${profileUser.followers?.length || 0} Followers &bull; ${profileUser.following?.length || 0} Following</p>
 ${followButton}
 </div>
 </div>
 <hr class="border-gray-500 my-6" />
 <h2 class="text-xl font-bold mb-4 text-[var(--accent-color)]">Videos by ${username}</h2>
 <div class="video-grid">
 ${videoCards}
 </div>
 </div>
 <script>
 document.addEventListener('DOMContentLoaded', () => {
 const followBtn = document.querySelector('.follow-btn');
 if(followBtn) {
 followBtn.addEventListener('click', async (e) => {
 e.preventDefault();
 if (!"${req.session.username}") {
 document.getElementById('loginModal').classList.remove('hidden');
 return;
 }
 const targetUsername = followBtn.dataset.uploader;
 try {
 const response = await fetch('/api/follow', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ targetUsername })
 });
 const data = await response.json();
 if (response.ok) {
 if (data.action === 'unfollowed') {
 followBtn.textContent = 'Follow';
 followBtn.classList.remove('unfollow');
 } else {
 followBtn.textContent = 'Unfollow';
 followBtn.classList.add('unfollow');
 }
 } else {
 alert(data.error);
 }
 } catch (error) {
 console.error('Error following user:', error);
 alert('An error occurred. Please try again.');
 }
 });
 }
 });
 </script>
 `;
    res.send(getHtmlTemplate(bodyContent, true, "", `Profile - ${username}`, req.session.username, user?.profilePic));
  });

  app.get("/logout", (req, res) => {
    req.session.destroy(err => {
      if (err) {
        console.error("Logout error:", err);
      }
      res.redirect("/");
    });
  });
}

module.exports = configureRoutes;