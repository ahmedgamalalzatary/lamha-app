// The name people see under the icon on Android, in every phone language (owner, 2026-12-03: وصّل
// only). Prebuild writes `name` (Wassal, also the project's internal name) into the default
// res/values/strings.xml app_name; this replaces only that label.
const { AndroidConfig, withStringsXml } = require('expo/config-plugins');

module.exports = function withDisplayName(config, label) {
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: 'app_name', translatable: 'false' }, _: label }],
      cfg.modResults,
    );
    return cfg;
  });
};
