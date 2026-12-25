/** What the demos on the page tell the 3D world. The world reads it in every frame. Times are in seconds, 0 = not yet. */
export const live = {
  /** Cybersecurity: when the simulated attack began. */
  attack: 0,
  /** Cloud: when the request left and when its answer came. */
  asked: 0,
  answered: 0,
  /** AI: the drawing, 8 x 8 brightness values. */
  input: new Float32Array(64),
  /** Draws the world again where it stands still. */
  wake: () => {},
};

export const clock = () => performance.now() / 1000;

/** The simulated attack: seconds between two logins, from its start to the shield, and how many it takes to raise the alert. */
export const ATTACK = { gap: 0.6, flight: 0.7, tries: 5 };
