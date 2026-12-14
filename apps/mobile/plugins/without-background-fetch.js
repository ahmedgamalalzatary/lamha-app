// iOS background modes: only `location`, for live tracking (contract §10, store-readiness §7).
// expo-task-manager's plugin always adds `fetch` (background fetch), which the app never uses, and
// App Review asks for each mode to be used for its purpose (guideline 2.5.4), so it is taken out.
const { withInfoPlist } = require('expo/config-plugins');

module.exports = function withoutBackgroundFetch(config) {
  return withInfoPlist(config, (cfg) => {
    const modes = (cfg.modResults.UIBackgroundModes ?? []).filter((m) => m !== 'fetch');
    if (modes.length) cfg.modResults.UIBackgroundModes = modes;
    else delete cfg.modResults.UIBackgroundModes;
    return cfg;
  });
};
