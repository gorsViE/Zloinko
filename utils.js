const fs = require("fs").promises;
const path = require("path");

const videoDir = path.join(__dirname, "video");
const thumbDir = path.join(__dirname, "thumbnails");
const sessionsDir = path.join(__dirname, "sessions");
const profilePicDir = path.join(__dirname, "profile_pics");
const metadataFile = path.join(__dirname, "videos.json");
const usersFile = path.join(__dirname, "users.json");
const notificationsFile = path.join(__dirname, "notifications.json");

async function ensureDirs() {
  try {
    await fs.mkdir(videoDir, {
      recursive: true
    });
    await fs.mkdir(thumbDir, {
      recursive: true
    });
    await fs.mkdir(sessionsDir, {
      recursive: true
    });
    await fs.mkdir(profilePicDir, {
      recursive: true
    });
    await fs.access(metadataFile).catch(async () => {
      await fs.writeFile(metadataFile, "{}");
    });
    await fs.access(usersFile).catch(async () => {
      await fs.writeFile(usersFile, "{}");
    });
    await fs.access(notificationsFile).catch(async () => {
      await fs.writeFile(notificationsFile, "{}");
    });
  } catch (err) {
    console.error("Failed to create directories or files:", err);
  }
}

async function initializeApp() {
  await ensureDirs();
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  const parts = [];
  if (h > 0) parts.push(h.toString().padStart(2, '0'));
  parts.push(m.toString().padStart(2, '0'));
  parts.push(s.toString().padStart(2, '0'));

  return parts.join(':');
}

async function loadData(filePath, defaultData = {}) {
  try {
    const data = await fs.readFile(filePath, "utf8");
    return JSON.parse(data);
  } catch (e) {
    console.error(`Could not load ${path.basename(filePath)}, starting with empty object.`);
    return defaultData;
  }
}

async function saveData(filePath, data) {
  try {
    await fs.writeFile(filePath, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error(`Failed to save ${path.basename(filePath)}:`, e);
  }
}

function getHtmlTemplate(bodyContent, showSidebar = true, activeSearch = "", pageTitle = "Zloinko", username, userProfilePic, userInteraction = null, redirectUrl = "", modalMessage = "", activeTab = "home") {
  const profilePicUrl = userProfilePic ? `/profile_pics/${userProfilePic}` : `https://placehold.co/32x32/2b2b2b/D6D6D6?text=U`;
  const loginButton = username
    ? `
 <div class="relative group">
 <a href="/profile/${username}" class="bg-[#008080] hover:bg-[#005f5f] text-white text-xs font-bold py-1 px-2 border border-[#005377] rounded-md flex items-center">
 <img src="${profilePicUrl}" alt="Profile" class="w-5 h-5 rounded-full mr-1 object-cover" />
 <span>${username}</span>
 </a>
 <a href="/logout" class="absolute top-full mt-2 left-0 w-full text-center bg-[#008080] hover:bg-[#005f5f] text-white text-xs font-bold py-1 px-2 border border-[#005377] rounded-md hidden group-hover:block">LOGOUT</a>
 </div>
 `
    : `<a href="/login?redirect_to=${encodeURIComponent(redirectUrl)}" class="bg-[#008080] hover:bg-[#005f5f] text-white text-xs font-bold py-1 px-2 border border-[#005377] rounded-md"><i class="fas fa-sign-in-alt mr-1"></i>LOGIN</a>`;

  const uploadLink = username
    ? `<a href="/upload-page" class="bg-[#008080] hover:bg-[#005f5f] text-white font-bold text-xs py-1 px-2 border border-[#005377] rounded-md"><i class="fas fa-upload mr-1"></i>UPLOAD</a>`
    : `<a href="/login?redirect_to=/upload-page" class="bg-[#008080] hover:bg-[#005f5f] text-white font-bold text-xs py-1 px-2 border border-[#005377] rounded-md"><i class="fas fa-upload mr-1"></i>UPLOAD</a>`;

  const sidebarHtml = showSidebar ? `
 <aside class="sidebar fixed top-10 left-0 bottom-0 w-24 p-2 overflow-y-auto z-10 hidden md:flex flex-col items-center">
 <ul class="flex flex-col items-center w-full space-y-2">
 <li class="w-full text-center">
 <a href="/" class="p-1 w-full flex flex-col items-center hover:bg-[var(--card-bg)] rounded-md ${activeTab === 'home' ? 'bg-[var(--card-bg)] text-[var(--accent-color)]' : ''}">
 <i class="fas fa-home text-lg"></i>
 <span class="text-xs">Home</span>
 </a>
 </li>
 <li class="w-full text-center">
 <a href="/trending" class="p-1 w-full flex flex-col items-center hover:bg-[var(--card-bg)] rounded-md ${activeTab === 'trending' ? 'bg-[var(--card-bg)] text-[var(--accent-color)]' : ''}">
 <i class="fas fa-fire text-lg"></i>
 <span class="text-xs">Trending</span>
 </a>
 </li>
 <li class="w-full text-center">
 <a href="/new" class="p-1 w-full flex flex-col items-center hover:bg-[var(--card-bg)] rounded-md ${activeTab === 'new' ? 'bg-[var(--card-bg)] text-[var(--accent-color)]' : ''}">
 <i class="fas fa-stream text-lg"></i>
 <span class="text-xs">New</span>
 </a>
 </li>
 <li class="my-2 border-b border-[var(--secondary-accent)] w-full"></li>
 <li class="w-full text-center">
 <a href="/results?search=" class="p-1 w-full flex flex-col items-center hover:bg-[var(--card-bg)] rounded-md">
 <i class="fas fa-search text-lg"></i>
 <span class="text-xs">Search</span>
 </a>
 </li>
 <li class="w-full text-center">
 <a href="#" class="p-1 w-full flex flex-col items-center hover:bg-[var(--card-bg)] rounded-md">
 <i class="fas fa-list text-lg"></i>
 <span class="text-xs">Categories</span>
 </a>
 </li>
 </ul>
 </aside>
 ` : '';

  const mainContentClass = showSidebar ? "flex-grow md:ml-24 p-5" : "flex-grow flex items-center justify-center p-5";
  const hiddenRedirect = redirectUrl ? `<input type="hidden" name="redirect_to" value="${redirectUrl}" />` : '';
  const modalScript = modalMessage ? `<script>window.modalMessage = "${modalMessage}";</script>` : '';
  const interactionScript = userInteraction ? `<script>window.userInteractionStatus = "${userInteraction}";</script>` : '';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${pageTitle}</title>
      <script src="https://cdn.tailwindcss.com"></script>
      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css">
      <style>
        :root {
          --bg-color: #2b2b2b;
          --sidebar-color: #2b2b2b;
          --text-color: #D6D6D6;
          --accent-color: #A4D608;
          --secondary-accent: #008080;
          --topbar-bg-start: #005377;
          --topbar-bg-end: #004764;
          --card-bg: #383838;
        }
        .light-theme {
          --bg-color: #f0f0f0;
          --sidebar-color: #ffffff;
          --text-color: #333333;
          --accent-color: #008080;
          --secondary-accent: #A4D608;
          --topbar-bg-start: #e0e0e0;
          --topbar-bg-end: #f0f0f0;
          --card-bg: #ffffff;
        }
        .high-contrast-theme {
          --bg-color: #000000;
          --sidebar-color: #000000;
          --text-color: #ffffff;
          --accent-color: #ffff00;
          --secondary-accent: #00ffff;
          --topbar-bg-start: #000000;
          --topbar-bg-end: #000000;
          --card-bg: #111111;
        }
        body {
          font-family: Arial, sans-serif;
          background-color: var(--bg-color);
          color: var(--text-color);
          transition: background-color 0.3s, color 0.3s;
        }
        .topbar {
          background: linear-gradient(180deg, var(--topbar-bg-start) 0%, var(--topbar-bg-end) 100%);
          border-bottom: 1px solid var(--secondary-accent);
          box-shadow: 0 2px 4px rgba(0,0,0,0.4);
        }
        .logo {
          color: var(--accent-color);
          font-weight: bold;
          text-shadow: 1px 1px 2px rgba(0,0,0,0.3);
        }
        .topbar input[type="text"] {
          background-color: var(--card-bg);
          border: 1px solid var(--secondary-accent);
          border-right: none;
          color: var(--text-color);
          border-radius: 4px 0 0 4px;
          box-shadow: inset 0 1px 2px rgba(0,0,0,0.2);
        }
        .topbar input[type="text"]::placeholder {
          color: var(--text-color);
        }
        .topbar button {
          background: linear-gradient(180deg, var(--accent-color) 0%, #87A907 100%);
          border: 1px solid var(--accent-color);
          color: #2b2b2b;
          font-weight: bold;
          border-radius: 0 4px 4px 0;
          box-shadow: 0 1px 2px rgba(0,0,0,0.2);
        }
        .topbar button:hover {
          background: linear-gradient(180deg, #B5E009 0%, var(--accent-color) 100%);
        }
        .sidebar {
          background-color: var(--sidebar-color);
          border-right: 1.5px solid var(--secondary-accent);
          box-shadow: 2px 0 5px rgba(0,0,0,0.2);
        }
        .sidebar li a {
          color: var(--text-color);
          font-weight: bold;
          transition: background-color 0.2s, color 0.2s;
          border-radius: 4px;
        }
        .sidebar li a:hover {
          background-color: var(--card-bg);
          color: var(--accent-color);
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.2);
        }
        .video-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
          gap: 20px;
        }
        .video-card {
          background-color: var(--card-bg);
          border: 1px solid var(--secondary-accent);
          border-radius: 6px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.2);
          transition: transform 0.2s, box-shadow 0.2s;
        }
        .video-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 4px 8px rgba(0,0,0,0.3);
        }
        .video-container, .video-info-box, .playlist-box, .form-container, .modal-content, .comments-section, .comment-box, .notification-dropdown {
          background-color: var(--card-bg);
          border: 1px solid var(--secondary-accent);
          border-radius: 6px;
          box-shadow: 0 2px 5px rgba(0,0,0,0.2);
        }
        .form-input, .form-input:focus, .comment-textarea {
          background: var(--bg-color);
          border: 1px solid var(--secondary-accent);
          border-radius: 4px;
          outline: none;
          box-shadow: inset 0 1px 2px rgba(0,0,0,0.2);
          color: var(--text-color);
        }
        .form-input::placeholder, .comment-textarea::placeholder {
          color: var(--text-color);
        }
        .settings-dropdown {
          background-color: var(--card-bg);
          border: 1px solid var(--secondary-accent);
          box-shadow: 0 4px 6px rgba(0,0,0,0.3);
          border-radius: 6px;
          z-index: 50;
        }
        .settings-dropdown a, .settings-dropdown button {
          color: var(--text-color);
          border-radius: 4-px;
          transition: background-color 0.2s;
        }
        .settings-dropdown a:hover, .settings-dropdown button:hover {
          background-color: var(--bg-color);
          color: var(--accent-color);
        }
        .form-button, .modal-btn, .home-btn, .comment-btn, .follow-btn {
          background: linear-gradient(180deg, var(--accent-color) 0%, #87A907 100%);
          color: #2b2b2b;
          font-weight: bold;
          border: 1px solid var(--accent-color);
          border-radius: 4px;
          box-shadow: 0 1px 2px rgba(0,0,0,0.2);
          transition: background 0.2s;
        }
        .form-button:hover, .modal-btn:hover, .home-btn:hover, .comment-btn:hover, .follow-btn:hover {
          background: linear-gradient(180deg, #B5E009 0%, var(--accent-color) 100%);
        }
        .follow-btn.unfollow {
          background: linear-gradient(180deg, var(--secondary-accent) 0%, #006060 100%);
          border-color: var(--secondary-accent);
          color: #fff;
        }
        .follow-btn.unfollow:hover {
          background: linear-gradient(180deg, #009090 0%, var(--secondary-accent) 100%);
        }
        .like-btn, .dislike-btn {
          transition: transform 0.1s;
        }
        .like-btn:active, .dislike-btn:active {
          transform: scale(0.95);
        }
        .like-btn.disabled, .dislike-btn.disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .thumbnail-placeholder {
            background-color: #2b2b2b;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #D6D6D6;
            font-weight: bold;
        }
        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background-color: rgba(0, 0, 0, 0.7);
          display: flex;
          justify-content: center;
          align-items: center;
          z-index: 100;
        }
        .modal-content {
          background-color: var(--card-bg);
          border: 1px solid var(--secondary-accent);
          border-radius: 6px;
          box-shadow: 0 2px 5px rgba(0,0,0,0.2);
          padding: 24px;
          max-width: 400px;
          text-align: center;
        }
        .message-box {
            position: fixed;
            top: 5rem;
            left: 50%;
            transform: translateX(-50%);
            background-color: var(--accent-color);
            color: #2b2b2b;
            font-weight: bold;
            padding: 10px 20px;
            border-radius: 5px;
            z-index: 101;
            opacity: 0;
            transition: opacity 0.5s ease-in-out;
        }
        .message-box.show {
            opacity: 1;
        }
        .notification-dropdown {
          position: absolute;
          right: 0;
          top: 100%;
          margin-top: 8px;
          width: 300px;
          max-height: 400px;
          overflow-y: auto;
          z-index: 50;
        }
        .notification-item {
          border-bottom: 1px solid var(--secondary-accent);
          transition: background-color 0.2s;
        }
        .notification-item:hover {
          background-color: var(--bg-color);
        }
        .notification-item:last-child {
          border-bottom: none;
        }
        .notification-bell.has-unread {
          color: var(--accent-color);
          position: relative;
        }
        .notification-bell.has-unread::after {
          content: '';
          position: absolute;
          top: -2px;
          right: -2px;
          width: 8px;
          height: 8px;
          background-color: red;
          border-radius: 50%;
          border: 1px solid var(--card-bg);
        }
        .notification-count {
            position: absolute;
            top: -5px;
            right: -5px;
            background-color: red;
            color: white;
            font-size: 10px;
            font-weight: bold;
            border-radius: 50%;
            padding: 2px 5px;
            min-width: 20px;
            text-align: center;
            line-height: 1;
        }

        @media (max-width: 640px) {
          .video-grid {
            justify-content: center;
          }
        }
      </style>
    </head>
    <body class="flex flex-col min-h-screen">
      <header class="topbar fixed top-0 left-0 right-0 z-20 h-10 flex items-center justify-between px-4">
        <a href="/" class="logo text-2xl font-bold">Zloinko</a>
        <div class="flex items-center">
          <form id="searchForm" action="/results" method="GET" class="flex">
            <input id="searchInput" name="search" placeholder="Search" value="${activeSearch.replace(/"/g, "&quot;")}" class="px-2 py-1 text-sm w-64 md:w-80 lg:w-96 focus:outline-none" />
            <button type="submit" class="px-3 py-1 text-sm"><i class="fas fa-search"></i></button>
          </form>
        </div>
        <div class="flex items-center gap-2 relative">
          ${username ? `
          <div class="relative">
            <button id="notificationBtn" class="bg-[#008080] hover:bg-[#005f5f] text-white text-xs font-bold py-1 px-2 border border-[#005377] rounded-md relative">
              <i class="fas fa-bell"></i>
              <span id="notificationCount" class="notification-count hidden">0</span>
            </button>
            <div id="notificationDropdown" class="notification-dropdown hidden">
              <div id="notificationList" class="flex flex-col">
                <p class="p-2 text-sm text-center">No new notifications.</p>
              </div>
            </div>
          </div>` : ''}
          ${uploadLink}
          <div class="relative">
            <button id="settingsBtn" class="bg-[#008080] hover:bg-[#005f5f] text-white text-xs font-bold py-1 px-2 border border-[#005377] rounded-md"><i class="fas fa-cog"></i></button>
            <div id="settingsDropdown" class="settings-dropdown absolute right-0 top-full mt-2 w-48 p-2 hidden">
              <h4 class="font-bold text-xs text-center border-b border-gray-500 pb-1 mb-2 text-[var(--accent-color)]">THEMES</h4>
              <div class="flex flex-col gap-1">
                <button data-theme="frutiger-metro" class="py-1 px-2 text-left text-xs font-bold w-full hover:bg-[var(--secondary-accent)]">Frutiger Metro</button>
                <button data-theme="light-theme" class="py-1 px-2 text-left text-xs font-bold w-full hover:bg-[var(--secondary-accent)]">Light</button>
                <button data-theme="high-contrast-theme" class="py-1 px-2 text-left text-xs font-bold w-full hover:bg-[var(--secondary-accent)]">High Contrast</button>
              </div>
              ${username ? `
              <div class="mt-2 pt-2 border-t border-gray-500">
                <a href="/account" class="block py-1 px-2 text-xs font-bold hover:bg-[var(--secondary-accent)]">Account Settings</a>
                <a href="/help" class="block py-1 px-2 text-xs font-bold hover:bg-[var(--secondary-accent)]">Help</a>
                <a href="/logout" class="block py-1 px-2 text-xs font-bold hover:bg-[var(--secondary-accent)]">Logout</a>
              </div>
              ` : `
              <div class="mt-2 pt-2 border-t border-gray-500">
                <a href="/help" class="block py-1 px-2 text-xs font-bold hover:bg-[var(--secondary-accent)]">Help</a>
              </div>
              `}
            </div>
          </div>
          ${loginButton}
        </div>
      </header>

      <div class="flex-grow flex pt-10">
        ${sidebarHtml}

        <main class="${mainContentClass}">
          ${bodyContent}
        </main>
      </div>

      <div id="loginModal" class="modal-overlay hidden">
          <div class="modal-content">
              <h3 class="font-bold text-lg mb-4 text-[var(--accent-color)]">You must be logged in to perform that action.</h3>
              <div class="flex justify-center gap-4">
                  <a href="/login?redirect_to=${encodeURIComponent(redirectUrl)}" class="modal-btn py-2 px-4">Log In</a>
                  <a href="/signup" class="modal-btn py-2 px-4">Sign Up</a>
              </div>
          </div>
      </div>

      <div id="messageModal" class="modal-overlay hidden">
          <div class="modal-content">
              <h3 id="modalMessageHeading" class="font-bold text-lg mb-4 text-[var(--accent-color)]"></h3>
              <p id="modalMessageText" class="mb-6"></p>
              <button id="closeModalBtn" class="modal-btn py-2 px-4">Close</button>
          </div>
      </div>
      
      <div id="success-message" class="message-box hidden"></div>

      <script>
        const settingsBtn = document.getElementById('settingsBtn');
        const settingsDropdown = document.getElementById('settingsDropdown');
        const themeButtons = settingsDropdown.querySelectorAll('button[data-theme]');
        const body = document.body;

        const savedTheme = localStorage.getItem('theme') || 'frutiger-metro';
        if (savedTheme !== 'frutiger-metro') {
          body.classList.add(savedTheme);
        }

        settingsBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          settingsDropdown.classList.toggle('hidden');
        });

        themeButtons.forEach(button => {
          button.addEventListener('click', (e) => {
            const newTheme = e.target.dataset.theme;

            body.classList.remove('light-theme', 'high-contrast-theme');

            if (newTheme !== 'frutiger-metro') {
              body.classList.add(newTheme);
              localStorage.setItem('theme', newTheme);
            } else {
              localStorage.removeItem('theme');
            }
            settingsDropdown.classList.add('hidden');
          });
        });

        window.addEventListener('click', (e) => {
          if (!settingsBtn.contains(e.target) && !settingsDropdown.contains(e.target)) {
            settingsDropdown.classList.add('hidden');
          }
        });
        
        // Notifications script
        const notificationBtn = document.getElementById('notificationBtn');
        const notificationDropdown = document.getElementById('notificationDropdown');
        const notificationCountSpan = document.getElementById('notificationCount');
        const notificationListDiv = document.getElementById('notificationList');

        let unreadNotificationCount = 0;
        
        async function fetchNotifications() {
          if (!notificationBtn) return;
          try {
            const response = await fetch('/api/notifications');
            if (response.ok) {
              const notifications = await response.json();
              displayNotifications(notifications);
            }
          } catch (error) {
            console.error('Error fetching notifications:', error);
          }
        }

        function displayNotifications(notifications) {
          notificationListDiv.innerHTML = '';
          unreadNotificationCount = 0;
          const unread = notifications.filter(n => !n.read);
          
          if (unread.length === 0) {
            notificationListDiv.innerHTML = '<p class="p-2 text-sm text-center">No new notifications.</p>';
            notificationCountSpan.classList.add('hidden');
            return;
          }
          
          unread.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          
          unread.forEach(notification => {
            unreadNotificationCount++;
            const item = document.createElement('a');
            item.href = notification.link;
            item.classList.add('p-2', 'block', 'text-sm', 'notification-item', 'font-bold');
            item.innerHTML = \`<p class="truncate">\${notification.message}</p><p class="text-xs text-gray-400">\${new Date(notification.timestamp).toLocaleString()}</p>\`;
            item.addEventListener('click', async (e) => {
              e.preventDefault();
              await markNotificationAsRead(notification.id);
              window.location.href = notification.link;
            });
            notificationListDiv.appendChild(item);
          });
          
          if (unreadNotificationCount > 0) {
            notificationCountSpan.textContent = unreadNotificationCount;
            notificationCountSpan.classList.remove('hidden');
          } else {
            notificationCountSpan.classList.add('hidden');
          }
        }

        async function markNotificationAsRead(id) {
          try {
            await fetch('/api/notifications/read', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ notificationId: id })
            });
            fetchNotifications();
          } catch (error) {
            console.error('Error marking notification as read:', error);
          }
        }

        if (notificationBtn) {
          notificationBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            notificationDropdown.classList.toggle('hidden');
            if (!notificationDropdown.classList.contains('hidden')) {
              fetchNotifications();
            }
          });

          window.addEventListener('click', (e) => {
            if (!notificationBtn.contains(e.target) && !notificationDropdown.contains(e.target)) {
              notificationDropdown.classList.add('hidden');
            }
          });
          
          fetchNotifications();
          setInterval(fetchNotifications, 60000);
        }
      </script>
    </body>
    </html>
    `;
}

module.exports = {
  ensureDirs,
  initializeApp,
  formatDuration,
  loadData,
  saveData,
  getHtmlTemplate
};