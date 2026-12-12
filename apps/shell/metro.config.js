const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
// npm-workspaces monorepo: let Metro see ../../packages
const root = path.resolve(__dirname, '../..');
const config = getDefaultConfig(__dirname);
config.watchFolders = [root];
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules'), path.join(root, 'node_modules')];
module.exports = config;
