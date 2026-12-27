// Android shell config. TRACKER_URL is set by the build workflow to the live GitHub Pages address.
module.exports = {
  appId: "app.talal.lifetracker",
  appName: "Life Tracker",
  webDir: "www",
  server: {
    url: process.env.TRACKER_URL || "https://example.invalid/",
    androidScheme: "https",
    cleartext: false,
  },
};
