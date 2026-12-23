/** Characters shown instead of the credential while it is hidden. */
export const MASK = '•'.repeat(24);

/** URL of an MCP endpoint of this deployment: `/mcp`, or an endpoint's path. */
export const mcpEndpoint = (path = '/mcp'): string => `${location.origin}${path}`;

/** The setup guide written for AI agents, served by this deployment. */
export const llmsTxtUrl = (): string => `${location.origin}/llms.txt`;
