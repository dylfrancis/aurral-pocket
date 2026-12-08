/** Saved for a server the app reaches through its own Tailscale node. */
export type TailscaleSettings = {
  /** A Headscale server, or Tailscale's when left out. */
  controlURL?: string;
  /**
   * Which of the app's Tailscale nodes reaches it, named for the account that
   * joined. Left out, the first account's.
   */
  node?: string;
};
