const path = require("path");

const rulebookDir = path.resolve(__dirname, "public/rulebooks");

module.exports = {
  typescript: {
    enableTypeChecking: false,
  },
  webpack: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
    configure: (webpackConfig) => {
      if (webpackConfig.resolve && Array.isArray(webpackConfig.resolve.plugins)) {
        for (const plugin of webpackConfig.resolve.plugins) {
          if (plugin && Array.isArray(plugin.allowedPaths)) {
            plugin.allowedPaths.push(rulebookDir);
          }
        }
      }
      if (webpackConfig.module && Array.isArray(webpackConfig.module.rules)) {
        const oneOfContainer = webpackConfig.module.rules.find((r) =>
          Array.isArray(r.oneOf)
        );
        if (oneOfContainer) {
          oneOfContainer.oneOf.unshift({
            test: /\.pdf$/,
            include: rulebookDir,
            type: "asset/inline",
            generator: {
              dataUrl: {
                mimetype: "application/octet-stream",
              },
            },
          });
        }
      }
      return webpackConfig;
    },
  },
  jest: {
    configure: {
      moduleNameMapper: {
        "^@/(.*)$": "<rootDir>/src/$1",
      },
    },
  },
};
