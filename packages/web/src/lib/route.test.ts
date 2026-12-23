import { describe, expect, it } from 'vitest';

import { pageTitles, Route, routeOf } from './route.ts';

describe('routeOf', () => {
  it('maps the setup page, the consent screen and everything else', () => {
    expect(routeOf('/')).toBe(Route.Home);
    expect(routeOf('/index.html')).toBe(Route.Home);
    expect(routeOf('/connect')).toBe(Route.Connect);
    expect(routeOf('/connect/')).toBe(Route.NotFound);
    expect(routeOf('/other')).toBe(Route.NotFound);
  });
});

describe('pageTitles', () => {
  it('titles each page with the product name', () => {
    const title = pageTitles('Moja PG MCP');
    expect(title('/')).toBe('Moja PG MCP');
    expect(title('/connect')).toBe('Connect · Moja PG MCP');
    expect(title('/nope')).toBe('Page not found · Moja PG MCP');
  });
});
