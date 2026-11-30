/**
 * OPTIONAL demo controller (brief section 8). Clearly a demo: the gain
 * below is an LQR design for the default parameters only.
 */
import type { Feedback } from './inputs';

/** LQR gain for defaults, Q = diag(100, 1, 10, 1), R = 1. Acts on [r, ṙ, θ, θ̇]. */
export const DEMO_K: [number, number, number, number] = [-11.029, -5.341, 13.438, 1.8];

export const DEMO_TAU_MAX = 5;

export const DEMO_FEEDBACK: Feedback = { K: DEMO_K, tauMax: DEMO_TAU_MAX };
