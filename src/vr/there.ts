/** An ordinary phone, which says it can for a cardboard box to hold it in: its pause screen stays as it is. */
export const phone = (agent: string): boolean => /Android/.test(agent) && /Mobile/.test(agent) && !/Quest|Oculus|\bVR\b/.test(agent);
/** Whether this browser, here and now, has a headset to show the game in: asked once as the page loads, and no longer than `most` ms, for the rest of the load waits on it. */
export async function vrThere(most = 400): Promise<boolean> {
  const xr = typeof navigator === 'undefined' ? undefined : navigator.xr;
  if (!xr || phone(navigator.userAgent)) return false;
  const asked = xr.isSessionSupported('immersive-vr').catch(() => false);
  return Promise.race([asked, new Promise<boolean>((no) => setTimeout(() => no(false), most))]);
}
