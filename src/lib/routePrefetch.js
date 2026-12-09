const routeLoaders = {
  '/about': () => import('../screens/About'),
  '/events': () => import('../screens/Events'),
  '/events/timeline': () => import('../screens/EventTimeline'),
  '/accommodation': () => import('../screens/Accommodation'),
  '/sponsors': () => import('../screens/Sponsors'),
  '/team': () => import('../screens/Team'),
  '/developers': () => import('../screens/DevelopersHub'),
  '/developers/sujal': () => import('../screens/Developers'),
  '/developers/aashutosh': () => import('../screens/DeveloperAashutosh'),
  '/faq': () => import('../screens/FaqPage'),
  '/contact': () => import('../screens/Contact'),
  '/policies': () => import('../screens/Legal'),
  '/downloads': () => import('../screens/Downloads'),
  '/register': () => import('../screens/Register'),
  '/signin': () => import('../screens/Auth'),
  '/signup': () => import('../screens/Auth'),
  '/admin-login': () => import('../screens/AdminLogin'),
  '/dashboard': () => import('../screens/Dashboard'),
  '/admin': () => import('../screens/Admin'),
};

const prefetched = new Set();

export function getRouteLoader(path) {
  return routeLoaders[path];
}

export function prefetchRoute(path) {
  const loader = routeLoaders[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}

export function scheduleIdleRoutePrefetch() {
  if (typeof window === 'undefined' || navigator.connection?.saveData) return () => {};
  const coreRoutes = ['/events', '/accommodation', '/downloads', '/team', '/sponsors', '/register'];
  let idx = 0;
  let cancelled = false;

  const step = () => {
    if (cancelled || idx >= coreRoutes.length) return;
    prefetchRoute(coreRoutes[idx++]);
    if (idx < coreRoutes.length) {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(step, { timeout: 2500 });
      } else {
        timerId = window.setTimeout(step, 350);
      }
    }
  };

  let idleId = null;
  let timerId = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(step, { timeout: 2500 });
    } else {
      step();
    }
  }, 1500);

  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
    if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId);
    }
  };
}
