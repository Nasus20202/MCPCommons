/** The OAuth consent screen, where the Worker's /oauth/authorize sends the user. */
export const CONNECT_PATH = '/connect';

export const Route = { Home: 'home', Connect: 'connect', NotFound: 'not-found' } as const;
export type Route = (typeof Route)[keyof typeof Route];

/** Which page a path shows; the setup page lives at the root only. */
export function routeOf(pathname: string): Route {
  switch (pathname) {
    case '/':
    case '/index.html':
      return Route.Home;
    case CONNECT_PATH:
      return Route.Connect;
    default:
      return Route.NotFound;
  }
}

/** Builds `pageTitle(pathname)` for a product name, e.g. `Moja PG MCP`. */
export function pageTitles(name: string): (pathname: string) => string {
  return (pathname) => {
    switch (routeOf(pathname)) {
      case Route.Home:
        return name;
      case Route.Connect:
        return `Connect · ${name}`;
      case Route.NotFound:
        return `Page not found · ${name}`;
    }
  };
}
