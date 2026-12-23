import { chromium, type Page } from '@playwright/test';

const AUTHORIZE_URL = /https?:\/\/\S+\/oauth\/authorize\?\S+/;

/** The authorization URL a client printed, once it has. */
export const authorizationUrl = (output: string): string | undefined => AUTHORIZE_URL.exec(output)?.[0];

export interface ConsentOptions {
  /** The label of the credential field on the consent page, e.g. `Credential` or `Access token (optional)`. */
  fieldLabel: string;
  /** What to type into that field. */
  credential: string;
}

/**
 * Plays the user: opens the authorization URL in a real browser, completes the consent page (either by filling
 * a credential field or by running a custom sign-in callback), and allows access. The browser is then sent to the
 * client's own callback server, which finishes the sign-in; the page is done once that server has answered.
 */
export async function approveAuthorization(
  authorizeUrl: string,
  options: ConsentOptions | ((page: Page) => Promise<void>),
): Promise<void> {
  const browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH && { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }),
  });
  try {
    const page = await browser.newPage();
    await page.goto(authorizeUrl);
    if (typeof options === 'function') await options(page);
    else await page.getByLabel(options.fieldLabel).fill(options.credential);
    await page.getByRole('button', { name: 'Allow access' }).click();
    // The consent page navigates away to the callback address, which is plain http on loopback.
    await page.waitForURL((url) => url.pathname.includes('callback'), { timeout: 15_000 });
  } finally {
    await browser.close();
  }
}
