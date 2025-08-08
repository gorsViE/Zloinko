const express = require("express");
const fs = require("fs").promises;
const path = require("path");
const multer = require("multer");
const session = require('express-session');
const FileStore = require('session-file-store')(session);

const { initializeApp, getHtmlTemplate } = require("./utils");
const configureRoutes = require("./routes");

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0'; // Added host to make the server accessible over the network

const sessionsDir = path.join(__dirname, "sessions");

async function startServer() {
  await initializeApp();

  app.use(session({
    store: new FileStore({ path: sessionsDir }),
    secret: 'a-very-secret-key-that-should-be-in-env',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
  }));

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  app.use("/video", express.static(path.join(__dirname, "video")));
  app.use("/thumbnails", express.static(path.join(__dirname, "thumbnails")));
  app.use("/profile_pics", express.static(path.join(__dirname, "profile_pics")));
  app.use(express.static("."));

  // Configure routes
  configureRoutes(app);

  app.listen(PORT, HOST, () => {
    console.log(`Server is running at http://${HOST}:${PORT}`);
  });
}

startServer();
