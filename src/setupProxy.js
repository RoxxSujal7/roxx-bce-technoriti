const { createProxyMiddleware } = require('http-proxy-middleware');

module.exports = function setupProxy(app) {
  const supabaseUrl = (process.env.REACT_APP_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!supabaseUrl) return;

  app.use(
    '/files',
    createProxyMiddleware({
      target: supabaseUrl,
      changeOrigin: true,
      pathRewrite: {
        '^/files': '/storage/v1/object/public/official-documents',
      },
    }),
  );
};
