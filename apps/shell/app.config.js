// Lets the hosted demo be served from a sub-path (https://<user>.github.io/CareQ/).
module.exports = ({ config }) => ({ ...config, experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL || '' } });
